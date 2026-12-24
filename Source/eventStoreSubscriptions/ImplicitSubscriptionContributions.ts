// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EventGenerationDelivery,
    EventStoreSubscriptionConstraint as ConstraintContract,
    EventStoreSubscriptionContributionRefusal as RefusalContract,
    type CommandResultContributeToEventStoreSubscriptionResponse,
    type ContributeToEventStoreSubscriptionResponse,
    type EventStoreSubscriptionContributionsClient
} from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { createHash, randomUUID } from 'node:crypto';
import { ensureCommandResponse } from '../connection/callResults.js';
import type { ChronicleConnection } from '../connection/index.js';
import type { EventTypeId, IEventTypes } from '../events/index.js';
import type { NamedTag } from '../events/NamedTag.js';
import { createLogger } from '../logging/createLogger.js';
import { EventStoreSubscriptionBuilder } from './EventStoreSubscriptionBuilder.js';
import type { EventStoreSubscriptionConstraint } from './EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';
import { ImplicitSubscriptionIdentifierInUse } from './ImplicitSubscriptionIdentifierInUse.js';
import { ImplicitSubscriptionIsConstrained } from './ImplicitSubscriptionIsConstrained.js';
import { ImplicitSubscriptionRefusal } from './ImplicitSubscriptionRefusal.js';
import { ImplicitSubscriptionRefused } from './ImplicitSubscriptionRefused.js';
import type { TemporaryContribution } from './TemporaryContribution.js';

const contributionsCapability = 'event-store-subscription-contributions';

/** The kernel accepts owners of 256 characters; this leaves room for the longest suffix. */
const maxIdentifierLength = 200;

const refusals: Partial<Record<RefusalContract, ImplicitSubscriptionRefusal>> = {
    [RefusalContract.KernelOwnedEventStore]: ImplicitSubscriptionRefusal.kernelOwnedEventStore,
    [RefusalContract.InvalidOwner]: ImplicitSubscriptionRefusal.invalidOwner,
    [RefusalContract.Constrained]: ImplicitSubscriptionRefusal.constrained,
    [RefusalContract.ConflictingPin]: ImplicitSubscriptionRefusal.conflictingPin,
    [RefusalContract.Contended]: ImplicitSubscriptionRefusal.contended,
    [RefusalContract.NoEventTypes]: ImplicitSubscriptionRefusal.noEventTypes
};

const constraints: Partial<Record<ConstraintContract, EventStoreSubscriptionConstraint>> = {
    [ConstraintContract.NamedTags]: 'namedTags',
    [ConstraintContract.GenerationDelivery]: 'pinnedGenerationDelivery'
};

/**
 * Records what is needed from each source store as contributions. The kernel forwards the union of all contributions, and
 * replaces only the contribution of the same owner.
 *
 * The owner is derived from the program identifier and the content: the same content is the same contribution, whichever
 * replica or registration sends it, and different content never replaces another. So an older replica that registers again
 * during a rolling deploy, or a service with the same program identifier, cannot remove event types others need. For the
 * same reason a contribution is never withdrawn once what needs it is registered: another client may rely on it.
 *
 * A runtime registration may still fail, and contributes under an owner of its own until it has succeeded.
 */
export class ImplicitSubscriptionContributions {
    private readonly _ownerPrefix: string;
    private readonly _logger: ReturnType<typeof createLogger>;

    constructor(
        private readonly _connection: ChronicleConnection,
        private readonly _targetEventStore: string,
        private readonly _eventTypes: IEventTypes,
        programIdentifier: string
    ) {
        this._ownerPrefix = programIdentifier.length <= maxIdentifierLength ? programIdentifier : `sha256:${sha256(programIdentifier)}`;
        this._logger = createLogger('@cratis/chronicle/ImplicitSubscriptionContributions', _connection.logger);
    }

    /** Whether the connected kernel takes contributions. */
    async isAvailable(): Promise<boolean> {
        // The capability check waits for the connection's clients; until then the connection has no services to look at.
        return await this._connection.hasKernelCapability(contributionsCapability) && !!this._connection.eventStoreSubscriptionContributions;
    }

    /** Starts the contribution of a runtime registration, with an owner unique to this attempt. */
    begin(): TemporaryContribution {
        return { owner: `${this._ownerPrefix}/registering/${randomUUID()}`, sources: new Set() };
    }

    /**
     * Contributes event types from a source store.
     * @param source - The source store.
     * @param needs - The event types of each part; an empty list means every event type this client knows.
     * @param namedTags - The filter the subscription must have.
     * @param temporary - The runtime registration to contribute for; without it, the contribution is there to stay.
     * @returns True when the kernel recorded it; false when the subscription must be registered directly.
     */
    async tryContribute(source: string, needs: readonly (readonly EventTypeId[])[], namedTags: readonly NamedTag[], temporary?: TemporaryContribution): Promise<boolean> {
        const eventTypes = this.expand(source, needs);
        // The kernel refuses a contribution without event types; a direct subscription still accepts it, with a warning.
        if (eventTypes.length === 0) return false;

        // Added up front: when the call fails without an answer, the kernel may still have recorded it.
        temporary?.sources.add(source);
        const response = await this.send('contribute to event store subscription', contributions => contributions.contributeToEventStoreSubscription({
            EventStore: source,
            TargetEventStore: this._targetEventStore,
            SubscriptionId: source,
            Owner: temporary?.owner ?? `${this._ownerPrefix}/${fingerprintOf(eventTypes, namedTags)}`,
            EventTypes: eventTypes.map(Id => ({ Id, Generation: 1, Tombstone: false })),
            GenerationDelivery: EventGenerationDelivery.Compatibility,
            NamedTags: namedTags.map(tag => ({ Name: tag.name, Value: tag.value }))
        }));
        if (response?.Accepted) return true;

        temporary?.sources.delete(source);
        if (!response || response.Refusal === RefusalContract.NotYetAvailable) return false;
        throw refusedBy(source, response, namedTags.length > 0);
    }

    /**
     * Withdraws the contribution of a runtime registration from every source store. A failure is logged and never thrown: it
     * only leaves the subscription forwarding more event types than needed, and must not hide the outcome of the registration.
     * @param temporary - The contribution to withdraw.
     */
    async withdraw(temporary: TemporaryContribution): Promise<void> {
        for (const source of temporary.sources) await this.logFailure(temporary, source, () => this.withdrawFrom(source, temporary));
    }

    /**
     * Replaces the contribution of a runtime registration that succeeded with one that stays. A source store keeps the
     * temporary contribution when the kernel does not record the other one, which is logged and never thrown.
     * @param temporary - The contribution to replace.
     * @param needsFrom - Gets the event types the registration needs from a source store.
     * @param filterFor - Gets the filter the subscription to a source store must have.
     */
    async keep(temporary: TemporaryContribution, needsFrom: (source: string) => readonly (readonly EventTypeId[])[], filterFor: (source: string) => readonly NamedTag[]): Promise<void> {
        for (const source of temporary.sources) {
            await this.logFailure(temporary, source, async () => {
                if (!await this.tryContribute(source, needsFrom(source), filterFor(source))) throw new ImplicitSubscriptionRefused(source, ImplicitSubscriptionRefusal.unknown);
                await this.withdrawFrom(source, temporary);
            });
        }
    }

    private async withdrawFrom(source: string, { owner }: TemporaryContribution): Promise<void> {
        const response = await this.send('withdraw event store subscription contribution', contributions => contributions.withdrawEventStoreSubscriptionContribution({
            EventStore: source,
            TargetEventStore: this._targetEventStore,
            SubscriptionId: source,
            Owner: owner
        }));
        if (!response?.Accepted) throw response ? refusedBy(source, response, false) : new ImplicitSubscriptionRefused(source, ImplicitSubscriptionRefusal.unknown);
    }

    private async logFailure({ owner }: TemporaryContribution, sourceEventStore: string, action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } catch (error) {
            this._logger.warn('Could not clean up the temporary event store subscription contribution of a runtime registration; the subscription may forward more event types than needed',
                { targetEventStore: this._targetEventStore, sourceEventStore, owner, error });
        }
    }

    /** Sends a command, once more when other writers got in between. Returns undefined when the kernel does not serve it. */
    private async send(operation: string, call: (contributions: EventStoreSubscriptionContributionsClient) => Promise<CommandResultContributeToEventStoreSubscriptionResponse>):
        Promise<ContributeToEventStoreSubscriptionResponse | undefined> {
        const contributions = this._connection.eventStoreSubscriptionContributions;
        if (!contributions) return undefined;
        const attempt = async () => ensureCommandResponse(operation, await call(contributions));
        try {
            const response = await attempt();
            return !response.Accepted && response.Refusal === RefusalContract.Contended ? await attempt() : response;
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) return undefined;
            throw error;
        }
    }

    private expand(source: string, needs: readonly (readonly EventTypeId[])[]): string[] {
        const everything = () => new EventStoreSubscriptionBuilder(this._eventTypes, new EventStoreSubscriptionId(source), source)
            .build().eventTypes.map(type => type.id.value);
        return [...new Set(needs.flatMap(types => types.length > 0 ? types.map(type => type.value) : everything()))].sort();
    }
}

function sha256(text: string): string {
    return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Identifies the content of a contribution, regardless of order. Clients share it, so changing it adds contributions. */
function fingerprintOf(eventTypes: readonly string[], namedTags: readonly NamedTag[]): string {
    const tags = namedTags.map(tag => JSON.stringify([tag.name, tag.value]));
    return sha256(JSON.stringify([[...eventTypes].sort(), tags.sort()])).slice(0, 32);
}

function refusedBy(source: string, { Refusal, Constraints }: ContributeToEventStoreSubscriptionResponse, filtered: boolean): Error {
    if (Refusal === RefusalContract.IdentifierInUse) return new ImplicitSubscriptionIdentifierInUse(source);

    const constrainedBy = Constraints.map(constraint => constraints[constraint]).filter(constraint => constraint !== undefined);
    // With a filter of our own, the kernel's answer does not tell whether the existing subscription has another filter or none.
    const existingIsConstrained = !filtered || !constrainedBy.includes('namedTags');
    if (Refusal === RefusalContract.Constrained && existingIsConstrained) return new ImplicitSubscriptionIsConstrained(source, constrainedBy);
    return new ImplicitSubscriptionRefused(source, refusals[Refusal] ?? ImplicitSubscriptionRefusal.unknown, constrainedBy);
}
