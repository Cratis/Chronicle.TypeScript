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
import { eventStore, eventType } from '../events/index.js';
import type { IProjectionBuilderFor } from '../projections/declarative/IProjectionBuilderFor.js';
import type { IProjectionFor } from '../projections/declarative/IProjectionFor.js';
import { projection } from '../projections/declarative/projection.js';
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

describe('when reading a read model only its projection knows', () => {
    let store: EventStore;
    let getInstanceByKey: ReturnType<typeof vi.fn>;
    let registerProjection: ReturnType<typeof vi.fn>;
    afterEach(() => store.disposeObservations());

    async function registered(): Promise<void> {
        getInstanceByKey = vi.fn().mockResolvedValue({ ReadModel: '{"id":"key"}' });
        const register = vi.fn().mockResolvedValue({});
        registerProjection = vi.fn().mockResolvedValue({});
        const connection = new Proxy({}, {
            get: (_target, service) => {
                if (service === 'logger') return undefined;
                if (service === 'readModels') return { getInstanceByKey, registerMany: register };
                if (service === 'projections') return { register: registerProjection };
                return new Proxy({}, { get: () => register });
            }
        }) as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [ExternalEvent, LocalEvent], reactors: [], reducers: [], readModels: [InferredModel],
            projections: [InferredProjection], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
        };
        store = new EventStore(new EventStoreName('store'), EventStoreNamespaceName.default, connection, new ConnectionLifecycle(), 'sink', artifacts);
        await store.registerArtifacts();
    }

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
        registerProjection.mockRejectedValue(new Error('rejected'));
        await store.projections.registerFor(RuntimeModel, builder => builder.from(LocalEvent)).catch(() => undefined);

        await expect(store.readModels.getInstanceById(RuntimeModel, 'key')).rejects.toThrow(/Unknown read model 'RuntimeModel'/);
    });
});
