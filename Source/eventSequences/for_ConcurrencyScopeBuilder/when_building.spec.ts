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
import { ConcurrencyScopeBuilder, getConcurrencyScopeDefinition } from '../ConcurrencyScopeBuilder.js';
import { EventSequenceNumber } from '../EventSequenceNumber.js';

chai.should();

class ScopeAccountOpened {}
eventType('scope-account-opened')(ScopeAccountOpened);

@eventSource({ name: 'ScopeAccount' })
@eventStream('Ledger')
class ScopeAccountEventSource {}

class NotAnEventSource {}
class NotAnEventType {}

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
        // The definition link is a symbol property, so it is not one of the wire fields compared here.
        Object.fromEntries(Object.entries(new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Ledger', '2026').build())).should.deep.equal({
            sequenceNumber: EventSequenceNumber.beforeFirst.value,
            eventSourceType: 'ScopeAccount',
            eventStreamType: 'Ledger',
            eventStreamId: '2026'
        });
    });

    it('should keep the link to the definition', () => {
        const scope = new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Ledger').build();
        getConcurrencyScopeDefinition(scope)!.should.equal(ScopeAccountEventSource);
    });

    it('should keep the link on a spread copy', () => {
        const scope = new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Ledger').build();
        getConcurrencyScopeDefinition({ ...scope, eventStreamId: 'copy' })!.should.equal(ScopeAccountEventSource);
    });

    it('should let a scope be updated in place with Object.assign', () => {
        const scope = new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Ledger').build();
        Object.assign(scope, { ...scope, eventStreamId: '2026' });
        scope.eventStreamId!.should.equal('2026');
        getConcurrencyScopeDefinition(scope)!.should.equal(ScopeAccountEventSource);
    });

    it('should refuse a stream the event source does not declare', () => {
        (() => new ConcurrencyScopeBuilder().forEventSource(ScopeAccountEventSource, 'Invoices'))
            .should.throw(EventStreamDoesNotBelongToEventSource);
    });

    it('should refuse a class that is not an event source', () => {
        (() => new ConcurrencyScopeBuilder().forEventSource(NotAnEventSource)).should.throw(UnknownEventSource);
    });
});

describe('when building a narrowed concurrency scope without a sequence number', () => {
    it('should expect no matching event', () => {
        new ConcurrencyScopeBuilder().withEventSourceId().withEventType(ScopeAccountOpened).build()
            .sequenceNumber.should.equal(EventSequenceNumber.beforeFirst.value);
    });
});

describe('when building a concurrency scope that names only wildcards', () => {
    it('should carry no expectation', () => {
        new ConcurrencyScopeBuilder().withEventStreamType('All').withEventStreamId('Default').withEventSourceType('Default').build()
            .sequenceNumber.should.equal(EventSequenceNumber.unset.value);
    });
});

describe('when building a concurrency scope for a class that is not an event type', () => {
    it('should refuse it', () => {
        (() => new ConcurrencyScopeBuilder().withEventType(NotAnEventType)).should.throw('is not decorated with @eventType()');
    });
});
