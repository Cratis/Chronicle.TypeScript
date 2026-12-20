// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { field } from '@cratis/fundamentals';
import { chai, describe, it } from 'vitest';
import { eventType } from '../../events/eventTypeDecorator.js';
import { unique } from '../../events/constraints/unique.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import type { IEventStore } from '../../IEventStore.js';
import { EventStoreForTesting, UnsupportedEventStoreOperation } from '../index.js';

chai.should();

class StoreAccountOpened {
    @field(String) @unique('StoreAccountName') name: string;
    constructor(name: string) { this.name = name; }
}
eventType('StoreAccountOpened')(StoreAccountOpened);

const create = (): EventStoreForTesting => new EventStoreForTesting({ artifacts: { eventTypes: [StoreAccountOpened] } });

describe('when using the event store in process', () => {
    it('should read back what was appended to the event log', async () => {
        const store: IEventStore = create();
        (await store.eventLog.append('account-1', new StoreAccountOpened('Primary'))).isSuccess.should.equal(true);

        const events = await store.eventLog.getFromSequenceNumber(EventSequenceNumber.first);
        events.map(event => [event.context.eventSourceId, event.content.name])
            .should.deep.equal([['account-1', 'Primary']]);
        store.eventTypes.getTypeFor(events[0].eventType.id).should.equal(StoreAccountOpened);
    });

    it('should refuse an append that violates a constraint', async () => {
        const store = create();
        await store.eventLog.append('account-1', new StoreAccountOpened('Primary'));

        const result = await store.eventLog.append('account-2', new StoreAccountOpened('Primary'));

        result.isSuccess.should.equal(false);
        result.constraintViolations.map(violation => violation.constraintId).should.deep.equal(['StoreAccountName']);
        (await store.eventLog.getFromSequenceNumber(EventSequenceNumber.first)).length.should.equal(1);
    });

    it('should keep a named event sequence isolated from the event log', async () => {
        const store = create();
        await store.eventLog.append('account-1', new StoreAccountOpened('Primary'));
        const outbox = store.getEventSequence(EventSequenceId.outbox);

        const result = await outbox.append('account-2', new StoreAccountOpened('Primary'));

        result.isSuccess.should.equal(true);
        result.sequenceNumber.value.should.equal(0n);
        store.getEventSequence(EventSequenceId.outbox).should.equal(outbox);
        store.getEventSequence(EventSequenceId.eventLog).should.equal(store.eventLog);
        (await store.eventLog.getFromSequenceNumber(EventSequenceNumber.first)).length.should.equal(1);
    });

    it.each([
        ['projections', (store: IEventStore) => store.projections],
        ['reactors', (store: IEventStore) => store.reactors],
        ['readModels', (store: IEventStore) => store.readModels],
        ['jobs', (store: IEventStore) => store.jobs]
    ])('should name %s when it is not supported in process', (member, access) => {
        const store = create();
        let error: unknown;
        try { access(store); } catch (caught) { error = caught; }
        (error instanceof UnsupportedEventStoreOperation).should.equal(true);
        (error as Error).message.should.include(`EventStoreForTesting.${member}`);
    });
});
