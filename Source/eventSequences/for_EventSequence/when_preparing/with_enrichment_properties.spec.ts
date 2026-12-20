// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it } from 'vitest';
import { eventType } from '../../../events/index.js';
import { a_prepared_sequence } from '../given_a_prepared_sequence.fixture.js';

chai.should();

class OrderPrepared {
    @field(Date) recordedAt = new Date(0);
    requestedAt = new Date(0);
    reference = 'default';
}
eventType('order-prepared')(OrderPrepared);

class FrozenOrderPrepared {
    constructor(readonly reference = 'default') { Object.freeze(this); }
}
eventType('frozen-order-prepared')(FrozenOrderPrepared);

describe('when a provider reads the prepared event after awaiting', () => {
    let observed: OrderPrepared;

    beforeEach(async () => {
        const { sequence } = a_prepared_sequence([async (_, { event }) => {
            await Promise.resolve();
            observed = event as OrderPrepared;
        }]);
        const event = new OrderPrepared();
        event.reference = 'prepared';
        event.recordedAt = new Date('2026-10-05T00:00:00Z');
        event.requestedAt = new Date('2026-10-04T00:00:00Z');

        const preparing = sequence.prepare(event);
        event.reference = 'edited';
        event.recordedAt.setUTCDate(6);
        event.requestedAt.setUTCDate(6);
        await preparing;
    });

    it('should see the captured property without a field declaration', () => observed.reference.should.equal('prepared'));
    it('should see the captured undeclared date as a Date', () => observed.requestedAt.should.deep.equal(new Date('2026-10-04T00:00:00Z')));
    it('should see the declared date rehydrated as a Date', () => observed.recordedAt.should.deep.equal(new Date('2026-10-05T00:00:00Z')));
});

describe('when the event constructor freezes the rehydrated instance', () => {
    let observed: FrozenOrderPrepared;

    beforeEach(async () => {
        const { sequence } = a_prepared_sequence([(_, { event }) => { observed = event as FrozenOrderPrepared; }]);
        await sequence.prepare(new FrozenOrderPrepared('prepared'));
    });

    it('should keep the constructor default for a property that cannot be restored', () => observed.reference.should.equal('default'));
});
