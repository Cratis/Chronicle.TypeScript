// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { RegistrationArtifactKind } from '../../../RegistrationArtifactKind.js';
import { trigger } from '../../index.js';
import { an_event_store } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {
    @field(String) orderId!: string;
}

@trigger('order-cancelled')
class OrderCancelled {}

describe('when the kernel accepts trigger registration', () => {
    it('should send all discovered contracts together even for a short-lived process', async () => {
        const { store, kernel, startup } = an_event_store();
        const { registerTriggers } = kernel.connection.occurrences;
        kernel.connection.occurrences.registerTriggers = request => {
            expect(startup.snapshot.pendingArtifacts.has(RegistrationArtifactKind.Trigger)).toBe(true);
            return registerTriggers(request);
        };

        await store.registerArtifacts();

        expect(startup.snapshot.pendingArtifacts.has(RegistrationArtifactKind.Trigger)).toBe(false);
        expect(kernel.calls).toEqual([{
            operation: 'registerTriggers',
            request: { EventStore: 'store', Triggers: [
                { Id: 'order-placed', Name: 'OrderPlaced', Schema: expect.any(String) },
                { Id: 'order-cancelled', Name: 'OrderCancelled', Schema: expect.any(String) }
            ] }
        }]);
        const request = kernel.calls[0].request as { Triggers: { Schema: string }[] };
        expect(JSON.parse(request.Triggers[0].Schema)).toMatchObject({
            type: 'object', properties: { orderId: { type: 'string' } }
        });
    });
});
