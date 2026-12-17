// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { field } from '@cratis/fundamentals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import { EventStore } from '../EventStore.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { eventStore, eventType } from '../events/index.js';
import type { IProjectionBuilderFor } from '../projections/declarative/IProjectionBuilderFor.js';
import type { IProjectionFor } from '../projections/declarative/IProjectionFor.js';
import { projection } from '../projections/declarative/projection.js';
import { fromEvent } from '../projections/modelBound/fromEvent.js';
import { readModel } from '../readModels/readModel.js';

@eventType('known-by-projection-external')
@eventStore('other')
class ExternalEvent {
    @field(String) title = '';
}

@eventType('known-by-projection-local')
class LocalEvent {
    @field(String) title = '';
}

class RuntimeModel {
    static readonly readModelId = 'runtime-registered-model';
    @field(String) id = '';
}

@readModel('inferred-model')
class InferredModel {
    @field(String) id = '';
    @field(String) heading = '';
}

@projection('inferred-projection')
class InferredProjection implements IProjectionFor<InferredModel> {
    define(builder: IProjectionBuilderFor<InferredModel>): void {
        builder.from(ExternalEvent, event => event.set(model => model.heading).to(e => e.title));
    }
}

@readModel('second-inferred-model')
class SecondInferredModel {
    @field(String) id = '';
    @field(String) caption = '';
}

@projection('second-inferred-projection')
class SecondInferredProjection implements IProjectionFor<SecondInferredModel> {
    define(builder: IProjectionBuilderFor<SecondInferredModel>): void {
        builder.from(LocalEvent, event => event.set(model => model.caption).to(e => e.title));
    }
}

@fromEvent(LocalEvent)
class LaterDiscoveredModel {
    static readonly readModelId = 'later-discovered-model';
    @field(String) id = '';
}

describe('when reading a read model only its projection knows', () => {
    let store: EventStore;
    let getInstanceByKey: ReturnType<typeof vi.fn>;
    let registerProjection: ReturnType<typeof vi.fn>;
    afterEach(() => store.disposeObservations());

    let readModels: Function[];
    let projections: Function[];
    let rejectedProjection: string | undefined;

    async function registered(): Promise<void> {
        getInstanceByKey = vi.fn().mockResolvedValue({ ReadModel: '{"id":"key"}' });
        const register = vi.fn().mockResolvedValue({});
        registerProjection = vi.fn((request: { Projections: { Identifier: string }[] }) => request.Projections[0].Identifier === rejectedProjection
            ? Promise.reject(new Error('rejected')) : Promise.resolve({}));
        const connection = new Proxy({}, {
            get: (_target, service) => {
                if (service === 'logger') return undefined;
                if (service === 'readModels') return { getInstanceByKey, registerMany: register };
                if (service === 'projections') return { register: registerProjection };
                return new Proxy({}, { get: () => register });
            }
        }) as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [ExternalEvent, LocalEvent], reactors: [], reducers: [],
            get readModels() { return readModels as IClientArtifactsProvider['readModels']; },
            get projections() { return projections as IClientArtifactsProvider['projections']; },
            seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
        };
        store = new EventStore(new EventStoreName('store'), EventStoreNamespaceName.default, connection, new ConnectionLifecycle(), 'sink', artifacts);
        await store.registerArtifacts();
    }

    beforeEach(() => {
        readModels = [InferredModel];
        projections = [InferredProjection];
        rejectedProjection = undefined;
    });

    async function readRequestFor(readModelType: new () => unknown): Promise<{ ReadModelIdentifier: string; EventSequenceId: string }> {
        await store.readModels.getInstanceById(readModelType, 'key');
        return getInstanceByKey.mock.calls.at(-1)![0];
    }

    it('should read a read model registered at runtime from the sequence it was registered with', async () => {
        await registered();
        await store.projections.registerFor(RuntimeModel, builder => builder.from(ExternalEvent));

        expect(await readRequestFor(RuntimeModel)).toMatchObject({ ReadModelIdentifier: 'runtime-registered-model', EventSequenceId: 'inbox-other' });
    });

    it('should read a read model inferred by a discovered projection from the sequence it was registered with', async () => {
        await registered();

        expect(await readRequestFor(InferredModel)).toMatchObject({ ReadModelIdentifier: 'inferred-model', EventSequenceId: 'inbox-other' });
    });

    it('should not read a read model whose runtime registration the kernel rejected', async () => {
        await registered();
        rejectedProjection = 'runtime-registered-model';
        await expect(store.projections.registerFor(RuntimeModel, builder => builder.from(LocalEvent))).rejects.toThrow(/rejected/);

        await expect(store.readModels.getInstanceById(RuntimeModel, 'key')).rejects.toThrow(/Unknown read model 'RuntimeModel'/);
    });

    it('should read the runtime registration of a read model that artifact metadata maps once it is discovered', async () => {
        await registered();
        await store.projections.registerFor(LaterDiscoveredModel, builder => builder.from(ExternalEvent), 'custom-runtime-projection');
        readModels = [InferredModel, LaterDiscoveredModel];

        expect(await readRequestFor(LaterDiscoveredModel)).toMatchObject({ ReadModelIdentifier: 'later-discovered-model', EventSequenceId: 'inbox-other' });
    });

    it('should read an inferred read model the kernel accepted when it rejects another projection in the same pass', async () => {
        projections = [InferredProjection, SecondInferredProjection];
        readModels = [InferredModel, SecondInferredModel];
        rejectedProjection = 'second-inferred-projection';
        await expect(registered()).rejects.toThrow(/rejected/);

        expect(await readRequestFor(InferredModel)).toMatchObject({ ReadModelIdentifier: 'inferred-model', EventSequenceId: 'inbox-other' });
    });
});
