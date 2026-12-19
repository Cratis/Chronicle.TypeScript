// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { chai, describe, it } from 'vitest';
import { EventType } from '../../events/EventType.js';
import { EventTypeGeneration } from '../../events/EventTypeGeneration.js';
import { EventTypeId } from '../../events/EventTypeId.js';
import { eventType } from '../../events/eventTypeDecorator.js';
import { eventSource, eventStream } from '../../eventSources/eventSource.js';
import { EventStreamDoesNotBelongToEventSource } from '../../eventSources/EventStreamDoesNotBelongToEventSource.js';
import { UnknownEventSource } from '../../eventSources/UnknownEventSource.js';
import { ConcurrencyScopeBuilder } from '../ConcurrencyScopeBuilder.js';
import { EventSequenceNumber } from '../EventSequenceNumber.js';

chai.should();

class ScopeAccountOpened {}
eventType('scope-account-opened')(ScopeAccountOpened);

@eventSource({ name: 'ScopeAccount' })
@eventStream('Ledger')
class ScopeAccountEventSource {}

class NotAnEventSource {}

describe('when building a concurrency scope without narrowing', () => {
    it('should carry no expectation', () => {
        new ConcurrencyScopeBuilder().build().should.deep.equal({ sequenceNumber: EventSequenceNumber.unset.value });
    });
});

describe('when building a concurrency scope with every narrowing', () => {
    const opened = new EventType(new EventTypeId('scope-account-opened'), EventTypeGeneration.first);
    const scope = new ConcurrencyScopeBuilder()
        .withSequenceNumber(new EventSequenceNumber(42n))
        .withEventSourceId()
        .withEventSourceType('Account')
        .withEventStreamType('Ledger')
        .withEventStreamId('2026')
        .withEventType(ScopeAccountOpened)
        .withEventTypes([opened])
        .build();

    it('should carry the sequence number and narrowing, with repeated event types kept once', () => {
        scope.should.deep.equal({
            sequenceNumber: 42n,
            eventSourceId: true,
            eventSourceType: 'Account',
            eventStreamType: 'Ledger',
            eventStreamId: '2026',
            eventTypes: [opened]
        });
    });
});

describe('when building a concurrency scope that expects no matching event', () => {
    it('should expect the scope to be empty', () => {
        new ConcurrencyScopeBuilder().withSequenceNumber(7n).expectingNoMatchingEvent().build()
            .sequenceNumber.should.equal(EventSequenceNumber.beforeFirst.value);
    });
});

describe('when building a concurrency scope for an event source definition', () => {
    it('should narrow to the event source type, its stream and the stream identifier', () => {
        new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Ledger', '2026').build().should.deep.equal({
            sequenceNumber: EventSequenceNumber.unset.value,
            eventSourceType: 'ScopeAccount',
            eventStreamType: 'Ledger',
            eventStreamId: '2026'
        });
    });

    it('should refuse a stream the event source does not declare', () => {
        (() => new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Invoices'))
            .should.throw(EventStreamDoesNotBelongToEventSource);
    });

    it('should refuse a class that is not an event source', () => {
        (() => new ConcurrencyScopeBuilder().forEventSource(NotAnEventSource)).should.throw(UnknownEventSource);
    });
});
