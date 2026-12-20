// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeVisibility, type RegisterEventTypesRequest } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { publishTo } from '../../../sinks/index.js';
import * as events from '../../index.js';

describe('when registering event types with and without public visibility', () => {
    it('should send public visibility only for public declarations and opted-in events owned by the publishing store', async () => {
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

        const registerEventTypes = vi.fn<(request: RegisterEventTypesRequest) => Promise<object>>().mockResolvedValue({});
        const connection = { eventTypes: { registerEventTypes } } as unknown as ChronicleConnection;
        const artifacts: IClientArtifactsProvider = {
            eventTypes: [OrderShipped, OrderDelivered, OrderPlaced, OrderReshipped], projections: [], readModels: [], constraints: [], reactors: [], reducers: [],
            eventTypeMigrations: [], globalForHandlers: [], seeders: [], webhooks: []
        };
        await new events.EventTypes('sales', connection, artifacts).register();

        expect(registerEventTypes.mock.calls[0][0].Types.map(type => [type.Type?.Id, type.Visibility])).toEqual([
            ['OrderShipped', EventTypeVisibility.Public],
            ['OrderDelivered', EventTypeVisibility.Public],
            ['OrderPlaced', EventTypeVisibility.Unspecified],
            ['OrderReshipped', EventTypeVisibility.Unspecified]
        ]);
    });
});
