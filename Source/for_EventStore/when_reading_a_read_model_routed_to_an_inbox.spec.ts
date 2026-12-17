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

let changingSequence = 'original-sequence';

class ChangingSequenceModel {
    static readonly readModelId = 'changing-sequence-model';
    @field(String) id = '';
}

@projection('changing-sequence', ChangingSequenceModel)
class ChangingSequenceProjection implements IProjectionFor<ChangingSequenceModel> {
    define(builder: IProjectionBuilderFor<ChangingSequenceModel>): void {
        builder.fromEventSequence(changingSequence).from(LocalEvent);
    }
}

class RuntimeModel {
    static readonly readModelId = 'runtime-read-model';
    @field(String) id = '';
}

class MisroutedModel {
    static readonly readModelId = 'misrouted-model';
    @field(String) id = '';
}

@eventStore('other')
@reducer('misrouted-reducer', 'explicit-sequence', MisroutedModel)
class MisroutedReducer {
    @handles(ExternalEvent)
    onExternal(_event: ExternalEvent, current?: MisroutedModel) { return current ?? new MisroutedModel(); }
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
    let getInstanceByKey: ReturnType<typeof vi.fn>;
    let registerProjection: ReturnType<typeof vi.fn>;
    afterEach(() => store.disposeObservations());

    async function registered(overrides: Partial<IClientArtifactsProvider> = {}, registerArtifacts = true): Promise<void> {
        const observe = vi.fn((_requests: unknown, options: { signal: AbortSignal }) => (async function* () {
            if (!options.signal.aborted) {
                await new Promise<void>(resolve => options.signal.addEventListener('abort', () => resolve(), { once: true }));
            }
        })());
        getInstanceByKey = vi.fn().mockResolvedValue({ ReadModel: '{"id":"key"}' });
        const register = vi.fn().mockResolvedValue({});
        registerProjection = vi.fn().mockResolvedValue({});
        const connection = new Proxy({}, {
            get: (_target, service) => {
                if (service === 'logger') return undefined;
                if (service === 'reactors' || service === 'reducers') return { observe };
                if (service === 'readModels') return { getInstanceByKey, registerMany: register };
                if (service === 'projections') return { register: registerProjection };
                return new Proxy({}, { get: () => register });
            }
        }) as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [ExternalEvent, LocalEvent], reactors: [], reducers: [ExternalReducer],
            readModels: [PassiveExternalModel, PassiveLocalModel, DeclarativeExternalModel, ReducedExternalModel],
            projections: [DeclarativeExternalProjection], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: [],
            ...overrides
        };
        store = new EventStore(new EventStoreName('store'), EventStoreNamespaceName.default, connection, new ConnectionLifecycle(), 'sink', artifacts);
        if (registerArtifacts) await store.registerArtifacts();
    }

    async function readSequenceFor(readModelType: new () => unknown): Promise<string> {
        await store.readModels.getInstanceById(readModelType, 'key');
        return getInstanceByKey.mock.calls.at(-1)![0].EventSequenceId;
    }

    it.each([
        ['a passive model-bound projection', PassiveExternalModel],
        ['a passive declarative projection', DeclarativeExternalModel],
        ['a reducer', ReducedExternalModel]
    ])('should read %s from the inbox it observes', async (_name, readModelType) => {
        await registered();
        expect(await readSequenceFor(readModelType)).toBe('inbox-other');
    });

    it('should read a projection of local events from the event log', async () => {
        await registered();
        expect(await readSequenceFor(PassiveLocalModel)).toBe('event-log');
    });

    it('should keep reading the sequence a projection was registered with after projections are discovered again', async () => {
        changingSequence = 'original-sequence';
        await registered({ projections: [DeclarativeExternalProjection, ChangingSequenceProjection],
            readModels: [PassiveExternalModel, ChangingSequenceModel] });
        changingSequence = 'changed-sequence';
        await store.projections.registerFor(RuntimeModel, builder => builder.from(LocalEvent));

        expect(await readSequenceFor(ChangingSequenceModel)).toBe('original-sequence');
    });

    it('should keep reading the sequence the kernel accepted when it rejects a changed registration', async () => {
        changingSequence = 'original-sequence';
        await registered({ projections: [DeclarativeExternalProjection, ChangingSequenceProjection],
            readModels: [PassiveExternalModel, ChangingSequenceModel] });
        changingSequence = 'rejected-sequence';
        registerProjection.mockRejectedValue(new Error('rejected'));
        await store.registerArtifacts('session-lost').catch(() => undefined);
        registerProjection.mockResolvedValue({});
        await store.projections.registerFor(RuntimeModel, builder => builder.from(LocalEvent));

        expect(await readSequenceFor(ChangingSequenceModel)).toBe('original-sequence');
    });

    it('should register a read model without resolving its observer routing', async () => {
        await registered({ reducers: [MisroutedReducer], readModels: [MisroutedModel] }, false);

        await expect(store.readModels.register(MisroutedModel)).resolves.toBeUndefined();
    });
});
