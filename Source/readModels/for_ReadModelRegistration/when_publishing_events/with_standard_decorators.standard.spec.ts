// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, type Constructor } from '@cratis/fundamentals';
import { ReadModelObserverType, type RegisterManyRequest } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import { EventSequenceId } from '../../../eventSequences/index.js';
import * as events from '../../../events/index.js';
import { Projections } from '../../../projections/Projections.js';
import { reducer } from '../../../reducers/reducer.js';
import { Reducers } from '../../../reducers/Reducers.js';
import { jsonSchemaProperty } from '../../../schemas/index.js';
import * as sinks from '../../../sinks/index.js';

@events.eventType()
class OrderPlaced {
    @field(Number) total = 0;
}

@events.eventType()
class OrderTotalConfirmed {
    @field(Number) total = 0;
}

const context = (targets: Constructor[], reducerTypes: Constructor[] = []) => {
    const artifacts: IClientArtifactsProvider = {
        eventTypes: [OrderPlaced, ...targets], projections: [], readModels: [], constraints: [], reactors: [], reducers: reducerTypes,
        eventTypeMigrations: [], globalForHandlers: [], seeders: [], webhooks: []
    };
    const registerMany = vi.fn<(request: RegisterManyRequest) => Promise<object>>().mockResolvedValue({});
    const connection = {
        readModels: { registerMany }, projections: { register: vi.fn().mockResolvedValue({}) }, reducers: { observe: async function* () {} }
    } as unknown as ChronicleConnection;
    return {
        registerMany,
        projections: new Projections('sales', 'default', connection, artifacts, sinks.WellKnownSinks.InMemory),
        reducers: new Reducers(artifacts, connection, 'sales', 'default', new ConnectionLifecycle(), sinks.WellKnownSinks.InMemory)
    };
};

function registerProjection(projections: Projections, target: typeof OrderTotalConfirmed) {
    return projections.registerFor(target, builder => builder.from(OrderPlaced, from => from.set(model => model.total).to(event => event.total)));
}

describe('when projections and reducers publish events instead of storing read models', () => {
    it.each([
        [EventSequenceId.outbox, () => sinks.PrivateEventTypeCannotBePublishedToOutbox],
        [EventSequenceId.eventLog, () => sinks.EventLogIsNotAPublicationTarget]
    ] as const)('should reject %s before the sink is registered', async (destination, errorType) => {
        @events.eventType()
        @sinks.publishTo(destination)
        class OrderTotalCalculated {
            @field(Number) total = 0;
        }
        const { projections, registerMany } = context([OrderTotalCalculated]);

        await expect(registerProjection(projections, OrderTotalCalculated)).rejects.toBeInstanceOf(errorType());
        expect(registerMany).not.toHaveBeenCalled();
    });

    it('should register a public outbox projection and a private reducer publishing to a custom sequence', async () => {
        @sinks.publishTo(EventSequenceId.outbox)
        @events.publicEvent
        @events.eventType()
        class OrderTotalPublished {
            @field(Number) @jsonSchemaProperty({ nullable: true, default: 0 }) total = 0;
        }
        @events.eventType()
        @sinks.publishTo('sales-audit')
        class OrderTotalAudited {
            @field(Number) total = 0;
        }
        @reducer('order-audit', undefined, OrderTotalAudited, false)
        class OrderAudit {
            @events.handles(OrderPlaced)
            record(event: OrderPlaced) { return { total: event.total }; }
        }
        const { projections, reducers, registerMany } = context([OrderTotalPublished, OrderTotalAudited], [OrderAudit]);
        try {
            await registerProjection(projections, OrderTotalPublished);
            await reducers.register();
        } finally {
            reducers.dispose();
        }

        const schema = JSON.parse(registerMany.mock.calls[0][0].ReadModels[0].Schema!);
        expect(schema.properties.total).toEqual({ type: 'number', format: '?' });
        expect(registerMany.mock.calls.flatMap(([request]) => request.ReadModels).map(model => [model.ObserverType, model.Sink])).toEqual([
            [ReadModelObserverType.Projection, expect.objectContaining({ TypeId: 'EventSequence', EventSequence: {
                EventType: { Id: 'OrderTotalPublished', Generation: 1, Tombstone: false }, EventSequence: 'outbox', IsPublic: true
            } })],
            [ReadModelObserverType.Reducer, expect.objectContaining({ TypeId: 'EventSequence', EventSequence: {
                EventType: { Id: 'OrderTotalAudited', Generation: 1, Tombstone: false }, EventSequence: 'sales-audit', IsPublic: false
            } })]
        ]);
    });

    it('should ignore nested event options in a read model but reject options on the root, including inherited ones', async () => {
        class Amount {
            @field(Number) @jsonSchemaProperty({ nullable: true, default: 0 }) value = 0;
        }
        class SharedAmount {
            @field(Number) total = 0;
            @field(Amount) amount = new Amount();
        }
        class InvalidReadModel extends Amount {
            @field(Number) total = 0;
        }
        const { projections, registerMany } = context([]);
        await registerProjection(projections, SharedAmount);
        const schema = JSON.parse(registerMany.mock.calls[0][0].ReadModels[0].Schema!);
        expect(schema.properties.amount.properties.value).toEqual({ type: 'number' });
        await expect(registerProjection(projections, InvalidReadModel)).rejects.toThrow(/InvalidReadModel\.value/);
        expect(registerMany).toHaveBeenCalledTimes(1);
    });

    it('should keep the configured sink when an event type has not opted into publishing', async () => {
        @events.eventType()
        @sinks.publishTo('sales-audit')
        class OrderTotalAudited extends OrderTotalConfirmed {}

        @events.eventType()
        class OrderTotalRecalculated extends OrderTotalAudited {}

        const { projections, registerMany } = context([OrderTotalRecalculated]);
        await registerProjection(projections, OrderTotalRecalculated);

        const sink = registerMany.mock.calls[0][0].ReadModels[0].Sink;
        expect(sink?.TypeId).toBe(sinks.WellKnownSinks.InMemory);
        expect(sink?.EventSequence).toBeUndefined();
    });
});
