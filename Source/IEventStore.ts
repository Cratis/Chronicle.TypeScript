// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { IEventLog } from './eventSequences/IEventLog.js';
import { IEventSequence } from './eventSequences/IEventSequence.js';
import { EventSequenceId } from './eventSequences/EventSequenceId.js';
import { EventStoreName } from './EventStoreName.js';
import type { ArtifactRegistrationResult } from './ArtifactRegistrationResult.js';
import { EventStoreNamespaceName } from './EventStoreNamespaceName.js';
import type { IEventSources } from './eventSources/IEventSources.js';
import type { Guid } from '@cratis/fundamentals';
import type { NamespaceBinding } from './namespaces/NamespaceBinding.js';
import { IEventTypes } from './events/IEventTypes.js';
import { IConstraints } from './events/constraints/IConstraints.js';
import { IProjections } from './projections/IProjections.js';
import type { IGraphs } from './projections/graphs/IGraphs.js';
import { IReactors } from './reactors/IReactors.js';
import { IReducers } from './reducers/IReducers.js';
import { IUnitOfWorkManager } from './transactions/IUnitOfWorkManager.js';
import { IJobs } from './jobs/IJobs.js';
import type { IOccurrences } from './occurrences/IOccurrences.js';
import type { IPatterns } from './patterns/index.js';
import { IWebhooks } from './webhooks/IWebhooks.js';
import { IEventSeeding } from './seeding/IEventSeeding.js';
import { IEventStoreSubscriptions } from './eventStoreSubscriptions/IEventStoreSubscriptions.js';
import type { IReadModelReactors } from './readModels/IReadModelReactors.js';
import { IReadModels } from './readModels/IReadModels.js';
import type { IDecisionReads } from './readModels/decisionReads/IDecisionReads.js';
import { IExternalServices } from './externalServices/IExternalServices.js';
import type { ICaptures } from './captures/ICaptures.js';
import type { ISecrets } from './secrets/ISecrets.js';
import { IIdentityManager } from './identities/IIdentityManager.js';
import { IPIIManager } from './compliance/IPIIManager.js';
import { IFailedPartitions } from './observation/IFailedPartitions.js';
import { IObservers } from './observation/IObservers.js';
import type { IBranches } from './branches/IBranches.js';

/**
 * Defines the API surface for an event store.
 * An event store is a logical grouping of event sequences within a namespace.
 */
export interface IEventStore {
    /**
     * Snapshot of the most recent artifact registration attempt, not observer readiness.
     * Optional for compatibility with event stores that do not perform kernel registration.
     */
    readonly registrationResult?: ArtifactRegistrationResult;

    /** The name of the event store. */
    readonly name: EventStoreName;

    /** The namespace of the event store. */
    readonly namespace: EventStoreNamespaceName;

    /** The primary event log sequence for this event store. */
    readonly eventLog: IEventLog;

    /**
     * The event source definitions for this event store.
     * Optional so custom {@link IEventStore} implementations written before event sources existed keep compiling;
     * the built-in `EventStore` always provides it.
     */
    readonly eventSources?: IEventSources;

    /** The event types manager for this event store. */
    readonly eventTypes: IEventTypes;

    /** The constraints manager for this event store. */
    readonly constraints: IConstraints;

    /** The projections manager for this event store. */
    readonly projections: IProjections;

    /**
     * The property graphs of this event store: the graph projections an application declares, with the decorators
     * or with the fluent builder. Optional so event stores written before graph projections keep working.
     */
    readonly graphs?: IGraphs;

    /** The reactors manager for this event store. */
    readonly reactors: IReactors;

    /** The reducers manager for this event store. */
    readonly reducers: IReducers;

    /** The read-models manager for this event store. */
    readonly readModels: IReadModels;

    /** Projection-backed decision guards. Optional for existing store implementations. */
    readonly decisionReads?: IDecisionReads;

    /** Client-managed read-model change consumers. Optional for existing store implementations. */
    readonly readModelReactors?: IReadModelReactors;

    /** The unit of work manager for transaction-scoped appends. */
    readonly unitOfWorkManager: IUnitOfWorkManager;

    /** Behavior pattern queries for this event store and namespace. */
    readonly patterns: IPatterns;

    /** The jobs manager for this event store. */
    readonly jobs: IJobs;

    /**
     * The occurrence effect receipts of the namespace this event store is bound to.
     * Optional so custom {@link IEventStore} implementations written before occurrences existed keep compiling;
     * the built-in `EventStore` always provides it.
     */
    readonly occurrences?: IOccurrences;

    /** The webhooks manager for this event store. */
    readonly webhooks: IWebhooks;

    /** The event store subscriptions manager for this event store. */
    readonly subscriptions: IEventStoreSubscriptions;

    /** The event seeding manager for this event store. */
    readonly seeding: IEventSeeding;

    /** The external services manager for this event store. */
    readonly externalServices: IExternalServices;

    /**
     * The captures of this event store: sources outside Chronicle, pulled in and appended as events.
     * Optional so custom {@link IEventStore} implementations written before captures existed keep compiling;
     * the built-in `EventStore` always provides it.
     */
    readonly captures?: ICaptures;

    /**
     * The write-only store of secrets operations of external services refer to by name.
     * Optional so custom {@link IEventStore} implementations written before secrets existed keep compiling;
     * the built-in `EventStore` always provides it.
     */
    readonly secrets?: ISecrets;

    /** The identities manager for this event store. */
    readonly identities: IIdentityManager;

    /** The PII (Personal Identifiable Information) compliance manager for this event store. */
    readonly pii: IPIIManager;

    /** The failed partitions manager for this event store. */
    readonly failedPartitions: IFailedPartitions;

    /**
     * The observers registered in the event store, for operating on them - listing what is registered, and
     * removing one whose declaring code is gone.
     */
    readonly observers: IObservers;

    /**
     * The rehearsals and branches of the namespace: register rehearsals, start, renew, discard and merge branches, and
     * open the event store of a rehearsal or branch to work in it.
     * Optional so custom {@link IEventStore} implementations written before rehearsals existed keep compiling;
     * the built-in `EventStore` always provides it.
     */
    readonly branches?: IBranches;

    /**
     * Gets an event sequence by its identifier.
     * @param id - The identifier of the event sequence to retrieve.
     * @returns The event sequence with the given identifier.
     */
    getEventSequence(id: EventSequenceId): IEventSequence;

    /**
     * Lists the namespaces available in this event store.
     * @returns An array of namespace names.
     */
    getNamespaces(): Promise<EventStoreNamespaceName[]>;

    /**
     * Looks up an authorized snapshot of an existing namespace: its canonical name, lifecycle status and, while open,
     * its current incarnation. The lookup never creates or recreates the namespace.
     * Optional so custom {@link IEventStore} implementations keep compiling; the built-in `EventStore` always provides it.
     * @param namespace - The namespace to look up.
     * @returns The {@link NamespaceBinding}.
     * @throws {@link NamespaceBindingsNotSupported} when the kernel cannot safely supply a binding.
     */
    lookupNamespaceBinding?(namespace: string | EventStoreNamespaceName): Promise<NamespaceBinding>;

    /**
     * Removes a namespace together with its observers, their reminders and the data Chronicle stores for it. Clients
     * connected to the namespace must stop using it first. Removing a namespace that does not exist does nothing; the
     * default namespace cannot be removed. With an incarnation, the namespace is removed only when that incarnation is
     * the current one: a different current incarnation refuses the removal and changes nothing, and removing an
     * incarnation that is already removed succeeds.
     * Optional so custom {@link IEventStore} implementations keep compiling; the built-in `EventStore` always provides it.
     * @param namespace - The namespace to remove.
     * @param incarnation - The incarnation the caller means to remove, for example from {@link lookupNamespaceBinding}.
     * @throws {@link RangeError} when the incarnation is empty.
     * @throws {@link NamespaceBindingsNotSupported} when an incarnation is given and the kernel cannot check it. Nothing was removed.
     */
    removeNamespace?(namespace: string | EventStoreNamespaceName, incarnation?: string | Guid): Promise<void>;
}
