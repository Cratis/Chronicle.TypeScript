// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { field } from '@cratis/fundamentals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import { EventStore } from '../EventStore.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { eventStore, eventType, handles } from '../events/index.js';
import type { IProjectionBuilderFor } from '../projections/declarative/IProjectionBuilderFor.js';
import type { IProjectionFor } from '../projections/declarative/IProjectionFor.js';
import { projection } from '../projections/declarative/projection.js';
import { fromEvent } from '../projections/modelBound/fromEvent.js';
import { passive } from '../projections/modelBound/passive.js';
import { reducer } from '../reducers/reducer.js';

@eventType('inbox-read-event')
@eventStore('other')
class ExternalEvent {}

@eventType('local-read-event')
class LocalEvent {}

@fromEvent(ExternalEvent)
@passive
class PassiveExternalModel {
    static readonly readModelId = 'passive-external-model';
    @field(String) id = '';
}

@fromEvent(LocalEvent)
@passive
class PassiveLocalModel {
    static readonly readModelId = 'passive-local-model';
    @field(String) id = '';
}

class DeclarativeExternalModel {
    static readonly readModelId = 'declarative-external-model';
    @field(String) id = '';
}

@projection('declarative-external', DeclarativeExternalModel)
class DeclarativeExternalProjection implements IProjectionFor<DeclarativeExternalModel> {
    define(builder: IProjectionBuilderFor<DeclarativeExternalModel>): void {
        builder.from(ExternalEvent).passive();
    }
}

class ReducedExternalModel {
    static readonly readModelId = 'reduced-external-model';
    @field(String) id = '';
}

@reducer('external-read-reducer', undefined, ReducedExternalModel)
class ExternalReducer {
    @handles(ExternalEvent)
    onExternal(_event: ExternalEvent, current?: ReducedExternalModel) { return current ?? new ReducedExternalModel(); }
}

describe('when reading a read model whose observer is routed to an inbox by inference', () => {
    let store: EventStore;
    afterEach(() => store.disposeObservations());

    async function readSequenceFor(readModelType: new () => unknown): Promise<string> {
        const observe = vi.fn((_requests: unknown, options: { signal: AbortSignal }) => (async function* () {
            if (!options.signal.aborted) {
                await new Promise<void>(resolve => options.signal.addEventListener('abort', () => resolve(), { once: true }));
            }
        })());
        const getInstanceByKey = vi.fn().mockResolvedValue({ ReadModel: '{"id":"key"}' });
        const register = vi.fn().mockResolvedValue({});
        const connection = new Proxy({}, {
            get: (_target, service) => {
                if (service === 'logger') return undefined;
                if (service === 'reactors' || service === 'reducers') return { observe };
                if (service === 'readModels') return { getInstanceByKey, registerMany: register };
                return new Proxy({}, { get: () => register });
            }
        }) as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [ExternalEvent, LocalEvent], reactors: [], reducers: [ExternalReducer],
            readModels: [PassiveExternalModel, PassiveLocalModel, DeclarativeExternalModel, ReducedExternalModel],
            projections: [DeclarativeExternalProjection], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
        };
        store = new EventStore(new EventStoreName('store'), EventStoreNamespaceName.default, connection, new ConnectionLifecycle(), 'sink', artifacts);
        await store.registerArtifacts();

        await store.readModels.getInstanceById(readModelType, 'key');
        return getInstanceByKey.mock.calls[0][0].EventSequenceId;
    }

    it.each([
        ['a passive model-bound projection', PassiveExternalModel],
        ['a passive declarative projection', DeclarativeExternalModel],
        ['a reducer', ReducedExternalModel]
    ])('should read %s from the inbox it observes', async (_name, readModelType) => {
        expect(await readSequenceFor(readModelType)).toBe('inbox-other');
    });

    it('should read a projection of local events from the event log', async () => {
        expect(await readSequenceFor(PassiveLocalModel)).toBe('event-log');
    });
});
