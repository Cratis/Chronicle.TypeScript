// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { field } from '@cratis/fundamentals';
import { chai, describe, it } from 'vitest';
import { eventType } from '../../events/eventTypeDecorator.js';
import { unique } from '../../events/constraints/unique.js';
import { constraint } from '../../events/constraints/constraint.js';
import type { IConstraintBuilder } from '../../events/constraints/IConstraintBuilder.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import type { IEventStore } from '../../IEventStore.js';
import { EventStoreForTesting, UnsupportedEventStoreOperation, type EventStoreForTestingOptions } from '../index.js';

chai.should();

class StoreAccountOpened {
    @field(String) @unique('StoreAccountName') name: string;
    constructor(name: string) { this.name = name; }
}
eventType('StoreAccountOpened')(StoreAccountOpened);

class StoreOutboxLabelled {
    @field(String) label: string;
    constructor(label: string) { this.label = label; }
}
eventType('StoreOutboxLabelled')(StoreOutboxLabelled);

class StoreOutboxLabel {
    define(builder: IConstraintBuilder) { builder.forEventSequences('outbox').unique(key => key.on(StoreOutboxLabelled, event => event.label)); }
}
constraint('StoreOutboxLabel')(StoreOutboxLabel);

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

    it('should enforce a constraint only on the sequence it names', async () => {
        const store = new EventStoreForTesting({ artifacts: { eventTypes: [StoreOutboxLabelled], constraints: [StoreOutboxLabel] } });
        const outbox = store.getEventSequence(EventSequenceId.outbox);
        await store.eventLog.append('a', new StoreOutboxLabelled('shared'));
        await outbox.append('a', new StoreOutboxLabelled('shared'));

        (await store.eventLog.append('b', new StoreOutboxLabelled('shared'))).isSuccess.should.equal(true);
        (await outbox.append('b', new StoreOutboxLabelled('shared'))).constraintViolations
            .map(violation => violation.constraintId).should.deep.equal(['StoreOutboxLabel']);
    });

    it.each([
        ['the event types it lists', (store: EventStoreForTesting) => { store.eventTypes.all.length = 0; }],
        ['the options it was created with', (_: EventStoreForTesting, options: EventStoreForTestingOptions) => { options.namespace = 'changed'; }]
    ])('should keep named sequences working after a caller changes %s', async (_, change) => {
        const options: EventStoreForTestingOptions = { artifacts: { eventTypes: [StoreAccountOpened] } };
        const store = new EventStoreForTesting(options);
        change(store, options);

        (await store.getEventSequence(EventSequenceId.outbox).append('account-1', new StoreAccountOpened('Primary'))).isSuccess.should.equal(true);
        store.namespace.value.should.equal('default');
        store.eventTypes.all.should.deep.equal([StoreAccountOpened]);
    });

    it('should keep options a caller supplies through getters', async () => {
        const occurred = new Date('2026-01-02T03:04:05.000Z');
        class GetterOptions {
            get artifacts() { return { eventTypes: [StoreAccountOpened] }; }
            get clock() { return () => occurred; }
        }
        const store = new EventStoreForTesting(new GetterOptions());
        const outbox = store.getEventSequence(EventSequenceId.outbox);
        await outbox.append('account-1', new StoreAccountOpened('Primary'));

        (await outbox.getFromSequenceNumber(EventSequenceNumber.first))[0].context.occurred.toISOString()
            .should.equal(occurred.toISOString());
    });

    it.each([
        ['projections', (store: IEventStore) => store.projections],
        ['reactors', (store: IEventStore) => store.reactors],
        ['readModels', (store: IEventStore) => store.readModels],
        ['jobs', (store: IEventStore) => store.jobs],
        ['occurrences', (store: IEventStore) => store.occurrences]
    ])('should name %s when it is not supported in process', (member, access) => {
        const store = create();
        let error: unknown;
        try { access(store); } catch (caught) { error = caught; }
        (error instanceof UnsupportedEventStoreOperation).should.equal(true);
        (error as Error).message.should.include(`EventStoreForTesting.${member}`);
    });
});
