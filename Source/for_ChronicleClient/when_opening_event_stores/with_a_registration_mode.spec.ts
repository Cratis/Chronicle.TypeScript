// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import { EventStoreStartupState } from '../../EventStoreStartupState.js';
import { RegistrationArtifactKind } from '../../RegistrationArtifactKind.js';
import { RegistrationMode } from '../../RegistrationMode.js';
import type { IClientArtifactsProvider } from '../../artifacts/IClientArtifactsProvider.js';
import { eventType } from '../../events/eventTypeDecorator.js';
import { fromEvent } from '../../projections/modelBound/fromEvent.js';
import { reactor } from '../../reactors/reactor.js';

const transport = vi.hoisted(() => ({
    connect: vi.fn(), ensureStore: vi.fn(), registerTypes: vi.fn(), registerModels: vi.fn(), registerProjection: vi.fn(), observe: vi.fn()
}));
vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        resetChannel = vi.fn();
        disconnect = vi.fn();
        connect = transport.connect;
        server = { getVersionInfo: vi.fn() };
        eventStores = { ensureEventStore: transport.ensureStore };
        eventTypes = { registerEventTypes: transport.registerTypes };
        readModels = { registerMany: transport.registerModels };
        projections = { register: transport.registerProjection };
        reactors = { observe: transport.observe };
    }
}));

@eventType('item')
class Item {}
@fromEvent(Item)
class ItemModel {}
@reactor('item-reactor')
class ItemReactor {}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [Item], readModels: [ItemModel], reactors: [ItemReactor], reducers: [], seeders: [], constraints: [],
    projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};
let client: ChronicleClient;

beforeEach(() => {
    vi.resetAllMocks();
    transport.ensureStore.mockResolvedValue({ IsAuthorized: true });
    transport.registerTypes.mockResolvedValue({});
    transport.registerModels.mockResolvedValue({});
    transport.registerProjection.mockResolvedValue({});
});
afterEach(() => client?.dispose());

function create(registrationMode: RegistrationMode): ChronicleClient {
    client = new ChronicleClient(ChronicleOptions.forShortLivedProcess('chronicle://localhost:35000', {
        registrationMode, discoveryPatterns: [], clientArtifactsProvider: artifacts
    }));
    return client;
}

describe('when opening an event store in a short-lived process', () => {
    it.each([
        [RegistrationMode.Inline, [1, 1, 1, 1, 0]],
        [RegistrationMode.EventTypesOnly, [1, 1, 0, 0, 0]],
        [RegistrationMode.AtDeployment, [0, 0, 0, 0, 0]]
    ] as const)('should perform only the registration work permitted by %s', async (mode, counts) => {
        await create(mode).getEventStore('store');
        expect([transport.ensureStore, transport.registerTypes, transport.registerModels, transport.registerProjection, transport.observe]
            .map(call => call.mock.calls.length)).to.deep.equal(counts);
    });

    it('should report startup progress and forget the handle and its status on eviction', async () => {
        const client = create(RegistrationMode.EventTypesOnly);
        const connected = Promise.withResolvers<void>();
        const registering = Promise.withResolvers<void>();
        const registered = Promise.withResolvers<object>();
        transport.connect.mockReturnValueOnce(connected.promise);
        transport.registerTypes.mockImplementationOnce(() => { registering.resolve(); return registered.promise; });
        const status = () => client.getStartupStatus('store', 'tenant', RegistrationMode.EventTypesOnly);
        const notStarted = {
            state: EventStoreStartupState.NotStarted, pendingArtifacts: new Set(),
            lastSuccessfulProjectionInteraction: null, oldestOutstandingProjectionCallAge: null
        };
        expect(status()).to.deep.equal(notStarted);
        const open = client.getEventStore('store', 'tenant');
        try {
            await vi.waitFor(() => expect(status().state).to.equal(EventStoreStartupState.Connecting));
            connected.resolve();
            await registering.promise;
            expect(status()).to.deep.equal({ ...notStarted,
                state: EventStoreStartupState.Registering, pendingArtifacts: new Set([RegistrationArtifactKind.EventType]) });
        } finally {
            connected.resolve();
            registered.resolve({});
        }
        const store = await open;
        expect(status()).to.deep.equal({ ...notStarted, state: EventStoreStartupState.Completed });
        client.evictEventStores();
        expect(status()).to.deep.equal(notStarted);
        expect(await client.getEventStore('store', 'tenant')).not.to.equal(store);
    });
});
