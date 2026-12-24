// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EventStoreSubscriptionConstraint,
    EventStoreSubscriptionContributionRefusal as Refusal,
    type ContributeToEventStoreSubscriptionRequest,
    type WithdrawEventStoreSubscriptionContributionRequest
} from '@cratis/chronicle.contracts';
import { vi, type Mock } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IEventTypes } from '../../../events/index.js';
import type { IChronicleLogger } from '../../../logging/IChronicleLogger.js';
import type { AddEventStoreSubscriptions, NamedTagContract } from '../../contracts.js';
import { EventStoreSubscriptions } from '../../EventStoreSubscriptions.js';
import { ImplicitSubscriptionContributions } from '../../ImplicitSubscriptionContributions.js';
import { ImplicitSubscriptions } from '../../ImplicitSubscriptions.js';

type Subscription = { source: string; tags: NamedTagContract[]; direct?: string[]; contributions: Map<string, string[]> };
type Client = { audiences?: Record<string, string[]>; knownEventTypes?: IEventTypes['all'] };

/** The subscriptions of one target store on a kernel that keeps what each owner contributed next to what was registered directly. */
export class a_kernel_taking_contributions {
    readonly subscriptions = new Map<string, Subscription>();
    capabilities = ['event-store-subscription-contributions'];

    /** Whether the connection has a client for the contributions of the kernel. */
    servesContributions = true;

    /** The refusals to answer the next contributions with, before the kernel decides for itself again. */
    readonly refusals: Refusal[] = [];

    readonly contribute = vi.fn(async (request: ContributeToEventStoreSubscriptionRequest) => {
        const refusal = this.refusals.shift();
        if (refusal !== undefined) return answer(refusal);
        if (request.Owner.trim() === '' || request.Owner.length > 256) return answer(Refusal.InvalidOwner);
        const types = request.EventTypes.map(type => type.Id);
        if (types.length === 0) return answer(Refusal.NoEventTypes);
        const existing = this.subscriptions.get(request.SubscriptionId);
        if (existing && existing.source !== request.EventStore) return answer(Refusal.IdentifierInUse);
        if (existing && !sameTags(existing.tags, request.NamedTags)) return answer(Refusal.Constrained, [EventStoreSubscriptionConstraint.NamedTags]);
        const subscription = existing ?? { source: request.EventStore, tags: request.NamedTags, contributions: new Map() };
        subscription.contributions.set(request.Owner, types);
        this.subscriptions.set(request.SubscriptionId, subscription);
        return answer(Refusal.None);
    });

    readonly withdraw = vi.fn(async (request: WithdrawEventStoreSubscriptionContributionRequest) => {
        const subscription = this.subscriptions.get(request.SubscriptionId);
        subscription?.contributions.delete(request.Owner);
        if (subscription && !subscription.direct && subscription.contributions.size === 0) this.subscriptions.delete(request.SubscriptionId);
        return answer(Refusal.None);
    });

    readonly add = vi.fn(async (request: AddEventStoreSubscriptions) => {
        for (const { Identifier, SourceEventStore, EventTypes, NamedTags } of request.Subscriptions) {
            this.subscriptions.set(Identifier, {
                source: SourceEventStore,
                tags: NamedTags ?? [],
                direct: EventTypes.map(type => type.Id),
                contributions: this.subscriptions.get(Identifier)?.contributions ?? new Map()
            });
        }
    });

    readonly getSubscriptions = vi.fn(async () => ({
        items: [...this.subscriptions].map(([Identifier, { source, tags }]) => ({
            Identifier, SourceEventStore: source, NamedTags: tags, EventTypes: this.eventTypesOf(Identifier).map(Id => ({ Id, Generation: 1, Tombstone: false }))
        }))
    }));

    readonly logger: { log: Mock<IChronicleLogger['log']> } = { log: vi.fn() };

    /**
     * Connects an application to the target store.
     * @param programIdentifier - The program identifier of the application; `Unknown` when it has not set one.
     * @param client - The configured audiences and the event types the application knows.
     * @returns The implicit subscriptions of the application.
     */
    aClient(programIdentifier: string, { audiences, knownEventTypes = [] }: Client = {}): ImplicitSubscriptions {
        const contributions = { contributeToEventStoreSubscription: this.contribute, withdrawEventStoreSubscriptionContribution: this.withdraw };
        const served = () => this.servesContributions ? contributions : undefined;
        let clientsReady = false;
        const connection = {
            logger: this.logger,
            getKernelVersion: async () => '19.273.0',
            hasKernelCapability: async (capability: string) => {
                clientsReady = true;
                return this.capabilities.includes(capability);
            },
            eventStoreSubscriptions: { add: this.add, getSubscriptions: this.getSubscriptions },
            get eventStoreSubscriptionContributions() {
                if (!clientsReady) throw new Error('The connection has not created its clients yet.');
                return served();
            }
        } as unknown as ChronicleConnection;
        const eventTypes = { all: knownEventTypes, hasFor: () => false } as unknown as IEventTypes;
        return new ImplicitSubscriptions(new EventStoreSubscriptions(eventTypes, 'target', connection), audiences,
            new ImplicitSubscriptionContributions(connection, 'target', eventTypes, programIdentifier));
    }

    /**
     * Gets the event types a subscription forwards.
     * @param id - The subscription identifier.
     * @returns The event type identifiers, sorted.
     */
    eventTypesOf(id: string): string[] {
        const subscription = this.subscriptions.get(id);
        return [...new Set([...subscription?.direct ?? [], ...[...subscription?.contributions.values() ?? []].flat()])].sort();
    }

    /**
     * Gets what each owner contributed to a subscription, whoever the owner is.
     * @param id - The subscription identifier.
     * @returns The event type identifiers of each contribution, sorted.
     */
    contributionsOf(id: string): string[][] {
        return [...this.subscriptions.get(id)?.contributions.values() ?? []].sort();
    }

    /**
     * Gets who contributed to a subscription.
     * @param id - The subscription identifier.
     * @returns The owners, sorted.
     */
    ownersOf(id: string): string[] {
        return [...this.subscriptions.get(id)?.contributions.keys() ?? []].sort();
    }
}

function answer(refusal: Refusal, constraints: EventStoreSubscriptionConstraint[] = []) {
    return {
        IsAuthorized: true, ValidationResults: [], ExceptionMessages: [],
        Response: { Accepted: refusal === Refusal.None, Refusal: refusal, Constraints: constraints, Ready: refusal === Refusal.None }
    };
}

function sameTags(left: NamedTagContract[], right: NamedTagContract[]): boolean {
    const keys = (tags: NamedTagContract[]) => tags.map(tag => `${tag.Name}=${tag.Value}`).sort().join();
    return keys(left) === keys(right);
}
