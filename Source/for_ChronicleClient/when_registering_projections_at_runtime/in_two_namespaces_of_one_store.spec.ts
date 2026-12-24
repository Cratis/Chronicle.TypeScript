// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import { EventStore } from '../../EventStore.js';
import type { IClientArtifactsProvider } from '../../artifacts/IClientArtifactsProvider.js';
import { eventStore, eventType } from '../../events/index.js';

chai.should();

type Subscription = { Identifier: string; SourceEventStore: string; EventTypes: { Id: string }[] };

const transport = vi.hoisted(() => ({
    subscriptions: new Map<string, string[]>(),
    definitions: new Map<string, unknown>(),
    add: vi.fn(),
    registerProjection: vi.fn()
}));

vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        constructor() {
            const known: Record<string, unknown> = {
                logger: undefined,
                hasKernelCapability: vi.fn().mockResolvedValue(false),
                resetChannel: vi.fn().mockResolvedValue(undefined),
                connect: vi.fn().mockResolvedValue(undefined),
                disconnect: vi.fn(),
                server: { getVersionInfo: vi.fn().mockResolvedValue({}) },
                eventStores: { ensureEventStore: vi.fn().mockResolvedValue({ IsAuthorized: true }) },
                eventStoreSubscriptions: {
                    add: transport.add,
                    getSubscriptions: vi.fn(async () => ({ items: [...transport.definitions.values()] }))
                },
                projections: { register: transport.registerProjection }
            };
            return new Proxy(this, {
                get: (_target, service) => service in known ? known[service as string] : new Proxy({}, { get: () => vi.fn().mockResolvedValue({}) })
            });
        }
    }
}));

@eventType('first-event')
@eventStore('other')
class FirstEvent {}

@eventType('second-event')
@eventStore('other')
class SecondEvent {}

class FirstModel {
    static readonly readModelId = 'first-model';
    @field(String) name = '';
}

class SecondModel {
    static readonly readModelId = 'second-model';
    @field(String) name = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [FirstEvent, SecondEvent], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
    projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe('when registering projections at runtime from the same source store in two namespaces of one store', () => {
    let client: ChronicleClient;

    beforeEach(async () => {
        vi.clearAllMocks();
        transport.subscriptions.clear();
        transport.definitions.clear();
        // The kernel keeps one subscription per identifier on the target store and replaces it on every add.
        transport.add.mockImplementation(async (request: { Subscriptions: Subscription[] }) => {
            for (const subscription of request.Subscriptions) {
                transport.subscriptions.set(subscription.Identifier, subscription.EventTypes.map(type => type.Id));
                transport.definitions.set(subscription.Identifier, subscription);
            }
            return {};
        });
        transport.registerProjection.mockResolvedValue({});
        vi.spyOn(EventStore.prototype, 'registerArtifacts').mockResolvedValue(undefined);
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            skipKeepAlive: true, discoveryPatterns: [], clientArtifactsProvider: artifacts
        }));

        const first = await client.getEventStore('store', 'tenant-a');
        const second = await client.getEventStore('store', 'tenant-b');
        await first.projections.registerFor(FirstModel, builder => builder.from(FirstEvent));
        await second.projections.registerFor(SecondModel, builder => builder.from(SecondEvent));
    });

    afterEach(() => { client.dispose(); vi.restoreAllMocks(); });

    it('should keep the event types of both in the subscription to the source store', () =>
        transport.subscriptions.get('other')!.should.deep.equal(['first-event', 'second-event']));
});
