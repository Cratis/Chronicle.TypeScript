// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { assert, describe, expect, it } from 'vitest';
import { OccurrenceRecordStatus, Occurrences, trigger, TriggerNotValid } from '../index.js';
import { an_event_store, noArtifacts } from '../for_TriggerRegistry/given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {
    @field(String) readonly orderId: string;

    constructor(orderId: string) {
        this.orderId = orderId;
    }
}

class OrderCancelled {}

describe('when recording a typed trigger', () => {
    it('should record the identity and the JSON payload of the discovered trigger', async () => {
        const { store, kernel } = an_event_store();
        await store.registerArtifacts();
        const { occurrences } = store;
        assert(occurrences instanceof Occurrences);
        const result = await occurrences.record(new OrderPlaced('o-1'), 'ingress-1');
        expect(result).toEqual({ id: kernel.ingressId, status: OccurrenceRecordStatus.recorded });
        const records = kernel.calls.filter(call => call.operation === 'recordOccurrence');
        expect(records).toHaveLength(1);
        expect(records[0].request).toMatchObject({ Trigger: 'order-placed', IdempotencyId: 'ingress-1' });
        expect(JSON.parse((records[0].request as { Payload: string }).Payload)).toEqual({ orderId: 'o-1' });
    });

    it.each([new OrderPlaced('o-1'), new OrderCancelled()])('should refuse an undiscovered trigger without sending it', async payload => {
        const { store, kernel } = an_event_store(noArtifacts);
        await store.registerArtifacts();
        const { occurrences } = store;
        assert(occurrences instanceof Occurrences);
        await expect(occurrences.record(payload, 'ingress-1')).rejects.toBeInstanceOf(TriggerNotValid);
        expect(kernel.calls).toEqual([]);
    });
});
