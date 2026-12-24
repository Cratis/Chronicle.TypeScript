// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EventGenerationDelivery,
    EventStoreSubscriptionConstraint as ConstraintContract,
    EventStoreSubscriptionContributionRefusal as RefusalContract,
    type CommandResultContributeToEventStoreSubscriptionResponse,
    type ContributeToEventStoreSubscriptionResponse
} from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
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
import { ImplicitSubscriptionRefused, type ImplicitSubscriptionRefusal } from './ImplicitSubscriptionRefused.js';

const contributionsCapability = 'event-store-subscription-contributions';

/** The program identifier an application has when it does not configure one. */
const unnamedProgram = 'Unknown';

const refusals: Partial<Record<RefusalContract, ImplicitSubscriptionRefusal>> = {
    [RefusalContract.KernelOwnedEventStore]: 'kernelOwnedEventStore',
    [RefusalContract.InvalidOwner]: 'invalidOwner',
    [RefusalContract.Constrained]: 'constrained',
    [RefusalContract.ConflictingPin]: 'conflictingPin',
    [RefusalContract.Contended]: 'contended',
    [RefusalContract.NoEventTypes]: 'noEventTypes'
};

const constraints: Partial<Record<ConstraintContract, EventStoreSubscriptionConstraint>> = {
    [ConstraintContract.NamedTags]: 'namedTags',
    [ConstraintContract.GenerationDelivery]: 'pinnedGenerationDelivery'
};

/**
 * Records what this application needs from each source store as a contribution of its own. The kernel forwards the union of
 * all contributions and replaces only the contribution of the same owner, so clients never overwrite each other.
 *
 * The owner is the program identifier, so every instance of an application shares one contribution and a new deployment
 * replaces what the previous one needed. An application without its own identifier cannot name an owner: all of those would
 * replace each other's contribution, so contributions are not used for them.
 */
export class ImplicitSubscriptionContributions {
    /** What this client may have recorded on the kernel, so that it only withdraws that. */
    private readonly _recorded = new Set<string>();
    private readonly _logger: ReturnType<typeof createLogger>;

    constructor(
        private readonly _connection: ChronicleConnection,
        private readonly _targetEventStore: string,
        private readonly _eventTypes: IEventTypes,
        private readonly _programIdentifier: string
    ) {
        this._logger = createLogger('@cratis/chronicle/ImplicitSubscriptionContributions', _connection.logger);
    }

    /** Whether the application can name an owner and the connected kernel takes contributions. */
    async isAvailable(): Promise<boolean> {
        const named = this._programIdentifier.trim() !== '' && this._programIdentifier !== unnamedProgram;
        return named && await this._connection.hasKernelCapability(contributionsCapability);
    }

    /**
     * Contributes everything an owner needs from a source store, replacing what it contributed before.
     * @param projectionId - The projection registered at runtime that needs it, or undefined for the registration pass.
     * @param source - The source store.
     * @param needs - The event types each part of the owner needs; an empty list means every event type this client knows.
     * @param namedTags - The filter the subscription must have.
     * @returns True when the kernel recorded it; false when the subscription must be registered directly.
     */
    async tryContribute(projectionId: string | undefined, source: string, needs: readonly (readonly EventTypeId[])[], namedTags: readonly NamedTag[]): Promise<boolean> {
        const eventTypes = this.expand(source, needs);
        // The kernel refuses a contribution without event types; a direct subscription still accepts it, with a warning.
        if (eventTypes.length === 0) return false;

        const owner = this.ownerOf(projectionId);
        const key = keyOf(owner, source);
        const alreadyRecorded = this._recorded.has(key);
        // Recorded up front: when the call fails without an answer, the kernel may still have it.
        this._recorded.add(key);
        const response = await this.send('contribute to event store subscription', () => this._connection.eventStoreSubscriptionContributions.contributeToEventStoreSubscription({
            EventStore: source,
            TargetEventStore: this._targetEventStore,
            SubscriptionId: source,
            Owner: owner,
            EventTypes: eventTypes.map(Id => ({ Id, Generation: 1, Tombstone: false })),
            GenerationDelivery: EventGenerationDelivery.Compatibility,
            NamedTags: namedTags.map(tag => ({ Name: tag.name, Value: tag.value }))
        }));
        if (response?.Accepted) return true;

        if (!alreadyRecorded) this._recorded.delete(key);
        if (!response || response.Refusal === RefusalContract.NotYetAvailable) return false;
        throw refusedBy(source, response, namedTags.length > 0);
    }

    /**
     * Restores what an owner needs from a source store after one of its registrations failed: the rest of its needs, or
     * nothing at all. Does nothing when this client recorded no contribution. A failure is logged and never thrown, so it
     * cannot hide why the registration failed.
     * @param projectionId - The projection whose registration failed.
     * @param source - The source store.
     * @param needs - What the owner still needs; empty when it needs nothing.
     * @param namedTags - The filter the subscription must have.
     */
    async restore(projectionId: string, source: string, needs: readonly (readonly EventTypeId[])[], namedTags: readonly NamedTag[]): Promise<void> {
        if (!this._recorded.has(keyOf(this.ownerOf(projectionId), source))) return;
        try {
            if (!await this.isAvailable()) return;
            if (needs.length > 0) await this.tryContribute(projectionId, source, needs, namedTags);
            else await this.withdraw(projectionId, source);
        } catch (error) {
            this._logger.warn('Could not restore the event store subscription contribution of a projection that failed to register; the subscription may forward more event types than needed', {
                targetEventStore: this._targetEventStore,
                sourceEventStore: source,
                projectionId,
                error
            });
        }
    }

    private async withdraw(projectionId: string, source: string): Promise<void> {
        const owner = this.ownerOf(projectionId);
        const response = await this.send('withdraw event store subscription contribution', () => this._connection.eventStoreSubscriptionContributions.withdrawEventStoreSubscriptionContribution({
            EventStore: source,
            TargetEventStore: this._targetEventStore,
            SubscriptionId: source,
            Owner: owner
        }));
        if (!response || response.Refusal === RefusalContract.NotYetAvailable) return;
        if (!response.Accepted) throw refusedBy(source, response, false);
        this._recorded.delete(keyOf(owner, source));
    }

    /** Sends a command, once more when other writers got in between. Returns undefined when the kernel does not serve it. */
    private async send(operation: string, call: () => Promise<CommandResultContributeToEventStoreSubscriptionResponse>):
        Promise<ContributeToEventStoreSubscriptionResponse | undefined> {
        const attempt = async () => ensureCommandResponse(operation, await call());
        try {
            const response = await attempt();
            return !response.Accepted && response.Refusal === RefusalContract.Contended ? await attempt() : response;
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) return undefined;
            throw error;
        }
    }

    private ownerOf(projectionId: string | undefined): string {
        return projectionId === undefined ? this._programIdentifier : `${this._programIdentifier}/projection/${projectionId}`;
    }

    private expand(source: string, needs: readonly (readonly EventTypeId[])[]): string[] {
        const everything = () => new EventStoreSubscriptionBuilder(this._eventTypes, new EventStoreSubscriptionId(source), source)
            .build().eventTypes.map(type => type.id.value);
        return [...new Set(needs.flatMap(types => types.length > 0 ? types.map(type => type.value) : everything()))].sort();
    }
}

function keyOf(owner: string, source: string): string {
    return JSON.stringify([owner, source]);
}

function refusedBy(source: string, { Refusal, Constraints }: ContributeToEventStoreSubscriptionResponse, filtered: boolean): Error {
    if (Refusal === RefusalContract.IdentifierInUse) return new ImplicitSubscriptionIdentifierInUse(source);

    const constrainedBy = Constraints.map(constraint => constraints[constraint]).filter(constraint => constraint !== undefined);
    // With a filter of our own, the kernel's answer does not tell whether the existing subscription has another filter or none.
    const existingIsConstrained = !filtered || !constrainedBy.includes('namedTags');
    if (Refusal === RefusalContract.Constrained && existingIsConstrained) return new ImplicitSubscriptionIsConstrained(source, constrainedBy);
    return new ImplicitSubscriptionRefused(source, refusals[Refusal] ?? 'unknown', constrainedBy);
}
