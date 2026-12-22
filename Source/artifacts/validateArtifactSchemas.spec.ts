// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it, vi } from 'vitest';
import { eventType } from '../events/eventTypeDecorator.js';
import { fromEvent } from '../projections/modelBound/fromEvent.js';
import { jsonSchemaProperty } from '../schemas/jsonSchemaProperty.js';
import { publishTo } from '../sinks/publishToDecorator.js';
import { IClientArtifactsProvider } from './IClientArtifactsProvider.js';
import { validateArtifactSchemas } from './validateArtifactSchemas.js';
import { EventStore } from '../EventStore.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { ChronicleConnection } from '../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';

@eventType('bad-event')
class BadEvent {
    @field(Array) items!: string[];
}

@fromEvent(BadEvent)
class BadReadModel {
    @field(Array) items!: string[];
}

@eventType('good-event')
class GoodEvent {}

const artifacts = {
    eventTypes: [BadEvent, GoodEvent],
    readModels: [BadReadModel]
} as unknown as IClientArtifactsProvider;

describe('artifact schema preflight', () => {
    it('blocks every Kernel registration when preflight fails', async () => {
        const register = vi.fn();
        const connection = new Proxy({}, {
            get: (_target, property) => property === 'logger' ? undefined : new Proxy({}, { get: () => register })
        }) as ChronicleConnection;
        const lifecycle = { onDisconnected: vi.fn(), onOwnerDisconnected: vi.fn(), onConnected: vi.fn() } as unknown as ConnectionLifecycle;
        const store = new EventStore(new EventStoreName('Test'), EventStoreNamespaceName.default, connection, lifecycle, 'sink');

        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(AggregateError);
        expect(register).not.toHaveBeenCalled();
    });

    it('uses an explicit artifact catalog for store discovery and schema preflight', async () => {
        const register = vi.fn();
        const connection = new Proxy({}, {
            get: () => new Proxy({}, { get: () => register })
        }) as ChronicleConnection;
        const lifecycle = { onDisconnected: vi.fn(), onOwnerDisconnected: vi.fn(), onConnected: vi.fn() } as unknown as ConnectionLifecycle;
        const catalog = { ...artifacts, eventTypes: [GoodEvent], readModels: [] } as IClientArtifactsProvider;
        const store = new EventStore(new EventStoreName('Test'), EventStoreNamespaceName.default, connection, lifecycle, 'sink', catalog);

        await store.eventTypes.discover();
        expect(store.eventTypes.all).toEqual([GoodEvent]);
        validateArtifactSchemas(catalog);
    });

    it('accepts a published event with declared options in the read-model catalog', () => {
        @eventType('published-amount')
        @publishTo('derived-events')
        class PublishedAmount {
            @field(Number) @jsonSchemaProperty({ nullable: true, default: 0 }) amount = 0;
        }
        const catalog = { ...artifacts, eventTypes: [], readModels: [PublishedAmount] };
        expect(() => validateArtifactSchemas(catalog)).not.toThrow();
    });

    it('rejects a read model with an event option on its own member in preflight', () => {
        class AmountReadModel {
            @field(Number) @jsonSchemaProperty({ nullable: true }) amount = 0;
        }
        const catalog = { ...artifacts, eventTypes: [], readModels: [AmountReadModel] };
        expect(() => validateArtifactSchemas(catalog)).toThrow(AggregateError);
    });

    it('collects all schema failures before registration', () => {
        try {
            validateArtifactSchemas(artifacts);
            throw new Error('Expected schema validation to fail');
        } catch (error) {
            expect(error).toBeInstanceOf(AggregateError);
            const aggregate = error as AggregateError;
            expect(aggregate.errors).toHaveLength(2);
            expect(aggregate.errors.map((failure: Error) => failure.message)).toEqual([
                expect.stringContaining('Event type BadEvent:'),
                expect.stringContaining('Read model BadReadModel:')
            ]);
        }
    });
});
