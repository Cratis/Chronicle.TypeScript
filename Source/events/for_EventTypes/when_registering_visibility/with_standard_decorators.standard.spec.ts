// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeVisibility, type RegisterEventTypesRequest } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { publishTo } from '../../../sinks/index.js';
import * as events from '../../index.js';

describe('when registering event types with and without public visibility', () => {
    it('should send public visibility for public declarations, foreign events and opted-in events owned by the publishing store', async () => {
        @events.eventType()
        @events.publicEvent
        class OrderShipped {}

        @events.eventType()
        @events.eventStore('sales')
        @publishTo('outbox')
        class OrderDelivered {}

        @events.eventType()
        @events.eventStore('sales')
        class OrderPlaced {}

        @events.eventType()
        class OrderReshipped extends OrderShipped {}

        @events.eventType()
        @events.eventStore('Other')
        class OrderImported {}

        const registerEventTypes = vi.fn<(request: RegisterEventTypesRequest) => Promise<object>>().mockResolvedValue({});
        const connection = { eventTypes: { registerEventTypes } } as unknown as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [OrderShipped, OrderDelivered, OrderPlaced, OrderReshipped, OrderImported], projections: [], readModels: [], constraints: [], reactors: [], reducers: [],
            eventTypeMigrations: [], globalForHandlers: [], seeders: [], webhooks: []
        };
        await new events.EventTypes('sales', connection, artifacts).register();

        expect(registerEventTypes.mock.calls[0][0].Types.map(type => [type.Type?.Id, type.Visibility])).toEqual([
            ['OrderShipped', EventTypeVisibility.Public],
            ['OrderDelivered', EventTypeVisibility.Public],
            ['OrderPlaced', EventTypeVisibility.Private],
            ['OrderReshipped', EventTypeVisibility.Private],
            ['OrderImported', EventTypeVisibility.Public]
        ]);
    });
});
