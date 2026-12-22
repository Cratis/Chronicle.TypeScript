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

class OrderReference {
    constructor(readonly value: string) {}
    format() { return `order:${this.value}`; }
}

class OrderWithLockedReference {
    readonly details = new OrderReference('details');
    constructor(readonly reference = 'default') {
        Object.defineProperty(this, 'reference', { writable: false, configurable: false });
    }
}
eventType('order-with-locked-reference')(OrderWithLockedReference);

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

describe('when a provider compares prepare and append for a locked property and nested class', () => {
    let views: { reference: string; formatted: string | undefined }[];

    beforeEach(async () => {
        views = [];
        const { sequence } = a_prepared_sequence([(_, { event }) => {
            const { reference, details } = event as OrderWithLockedReference;
            views.push({ reference, formatted: details instanceof OrderReference ? details.format() : undefined });
        }]);
        const event = new OrderWithLockedReference('captured');
        await sequence.append('source', event);
        await sequence.prepare(event);
    });

    it('should expose the live event on append and the detached snapshot on prepare', () => {
        views.should.deep.equal([
            { reference: 'captured', formatted: 'order:details' },
            { reference: 'default', formatted: undefined }
        ]);
    });
});
