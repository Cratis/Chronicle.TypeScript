// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IEventStore } from '../IEventStore.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import type { IEventLog } from '../eventSequences/IEventLog.js';
import type { IEventSequence } from '../eventSequences/IEventSequence.js';
import type { IEventTypes } from '../events/IEventTypes.js';
import type { IConstraints } from '../events/constraints/IConstraints.js';
import type { IProjections } from '../projections/IProjections.js';
import type { IReactors } from '../reactors/IReactors.js';
import type { IReducers } from '../reducers/IReducers.js';
import type { IReadModels } from '../readModels/IReadModels.js';
import type { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import type { IPatterns } from '../patterns/index.js';
import type { IJobs } from '../jobs/IJobs.js';
import type { IOccurrences } from '../occurrences/IOccurrences.js';
import type { IWebhooks } from '../webhooks/IWebhooks.js';
import type { IEventStoreSubscriptions } from '../eventStoreSubscriptions/IEventStoreSubscriptions.js';
import type { IEventSeeding } from '../seeding/IEventSeeding.js';
import type { IExternalServices } from '../externalServices/IExternalServices.js';
import type { ICaptures } from '../captures/ICaptures.js';
import type { ISecrets } from '../secrets/ISecrets.js';
import type { IIdentityManager } from '../identities/IIdentityManager.js';
import type { IPIIManager } from '../compliance/IPIIManager.js';
import type { IFailedPartitions } from '../observation/IFailedPartitions.js';
import type { IObservers } from '../observation/IObservers.js';
import { resolveScenarioCatalog, type ScenarioCatalog } from './EventScenario.js';
import type { EventStoreForTestingOptions } from './EventStoreForTestingOptions.js';
import { InProcessConstraintNames } from './InProcessConstraintNames.js';
import { InProcessEventSequence } from './InProcessEventSequence.js';
import { InProcessEventTypes } from './InProcessEventTypes.js';
import { UnsupportedEventStoreOperation } from './UnsupportedEventStoreOperation.js';

const kernelOnly = 'It is served by the kernel.';

/**
 * An in-process {@link IEventStore} for tests: no kernel, connection or network. Every event sequence, including the
 * event log, appends and reads in memory with the selected event types and constraints; each sequence keeps its own
 * history and constraint index. Members served by the kernel throw {@link UnsupportedEventStoreOperation}.
 */
export class EventStoreForTesting implements IEventStore {
    readonly name = new EventStoreName('test-event-store');
    readonly namespace = new EventStoreNamespaceName('default');
    readonly eventTypes: IEventTypes;
    readonly constraints: IConstraints;
    private readonly _catalog: ScenarioCatalog;
    private readonly _sequences = new Map<string, InProcessEventSequence>();
    private readonly _options: EventStoreForTestingOptions;

    constructor(options: EventStoreForTestingOptions = {}) {
        // Snapshot each supported option by reading it, so getter-backed options keep their values and later caller
        // changes cannot alter sequences created on demand.
        this._options = Object.freeze({
            artifacts: options.artifacts,
            constraints: options.constraints,
            eventStore: options.eventStore,
            namespace: options.namespace,
            clock: options.clock,
            correlationId: options.correlationId
        });
        this._catalog = resolveScenarioCatalog(this._options);
        this.eventTypes = new InProcessEventTypes(this._catalog.eventTypes);
        this.constraints = new InProcessConstraintNames(this._catalog.constraintNames);
        this.getEventSequence(EventSequenceId.eventLog);
    }

    get eventLog(): IEventLog { return this.getEventSequence(EventSequenceId.eventLog); }

    getEventSequence(id: EventSequenceId): IEventSequence {
        let sequence = this._sequences.get(id.value);
        if (!sequence) {
            sequence = new InProcessEventSequence(this._options, this._catalog.eventTypes, this._catalog.constraintsFor(id.value), id);
            this._sequences.set(id.value, sequence);
        }
        return sequence;
    }

    /** No namespaces are listed in process, matching the .NET test event store. */
    async getNamespaces(): Promise<EventStoreNamespaceName[]> { return []; }

    get projections(): IProjections { throw new UnsupportedEventStoreOperation('projections', 'Projections run in the kernel; use ReadModelScenario.'); }
    get reactors(): IReactors { throw new UnsupportedEventStoreOperation('reactors', 'Reactors are observed by the kernel; use ReactorScenario.'); }
    get reducers(): IReducers { throw new UnsupportedEventStoreOperation('reducers', 'Reducers are observed by the kernel; use ReadModelScenario.'); }
    get readModels(): IReadModels { throw new UnsupportedEventStoreOperation('readModels', 'Read models are produced by the kernel; use ReadModelScenario.'); }
    get unitOfWorkManager(): IUnitOfWorkManager { throw new UnsupportedEventStoreOperation('unitOfWorkManager', 'Transactions require a kernel.'); }
    get patterns(): IPatterns { throw new UnsupportedEventStoreOperation('patterns', kernelOnly); }
    get jobs(): IJobs { throw new UnsupportedEventStoreOperation('jobs', kernelOnly); }
    get occurrences(): IOccurrences { throw new UnsupportedEventStoreOperation('occurrences', kernelOnly); }
    get webhooks(): IWebhooks { throw new UnsupportedEventStoreOperation('webhooks', kernelOnly); }
    get subscriptions(): IEventStoreSubscriptions { throw new UnsupportedEventStoreOperation('subscriptions', kernelOnly); }
    get seeding(): IEventSeeding { throw new UnsupportedEventStoreOperation('seeding', kernelOnly); }
    get externalServices(): IExternalServices { throw new UnsupportedEventStoreOperation('externalServices', kernelOnly); }
    get captures(): ICaptures { throw new UnsupportedEventStoreOperation('captures', kernelOnly); }
    get secrets(): ISecrets { throw new UnsupportedEventStoreOperation('secrets', kernelOnly); }
    get identities(): IIdentityManager { throw new UnsupportedEventStoreOperation('identities', kernelOnly); }
    get pii(): IPIIManager { throw new UnsupportedEventStoreOperation('pii', kernelOnly); }
    get failedPartitions(): IFailedPartitions { throw new UnsupportedEventStoreOperation('failedPartitions', kernelOnly); }
    get observers(): IObservers { throw new UnsupportedEventStoreOperation('observers', kernelOnly); }
}
