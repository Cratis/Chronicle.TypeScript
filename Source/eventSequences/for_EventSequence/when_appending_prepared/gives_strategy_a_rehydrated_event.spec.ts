// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it, vi } from 'vitest';
import { subject } from '../../../compliance/subject.js';
import { eventType } from '../../../events/index.js';
import type { EventEnrichmentProvider } from '../../index.js';
import { a_prepared_sequence } from '../given_a_prepared_sequence.fixture.js';

chai.should();

@eventType('order-confirmed')
class OrderConfirmed {
    #prefix = 'secret-';
    @field(String) label: string;
    constructor(label = 'none') { this.label = label; }
    get secret() { return this.#prefix + this.label; }
}

@eventType('membership-granted')
class MembershipGranted {
    @subject() @field(String) personId: string;
    constructor(personId = 'none') { this.personId = personId; }
}

class Nested {
    @field(String, true) items: string[] = ['a'];
}

@eventType('invoice-issued')
class InvoiceIssued {
    @field(String) name = 'nested';
    @field(Nested) nested = new Nested();
}

@eventType('receipt-uploaded')
class ReceiptUploaded {
    @field(String) name = 'bytes';
    data = new Uint8Array([1, 2, 3]);
}

const strategySeeing = <T>(read: (event: T) => unknown, seen: unknown[], mutate?: (event: T) => void) =>
    vi.fn().mockImplementation((context: { events: { event: T }[] }) => {
        const event = context.events[0].event;
        seen.push(read(event));
        mutate?.(event);
        return undefined;
    });

describe('when a custom strategy reads a private-backed getter of a prepared event', () => {
    const seen: unknown[] = [];
    beforeEach(async () => {
        seen.length = 0;
        const { sequence } = a_prepared_sequence([], undefined, strategySeeing<OrderConfirmed>(e => e.secret, seen));
        await sequence.appendPrepared('source', await sequence.prepare(new OrderConfirmed('abc')));
    });
    it('should read the value', () => seen.should.deep.equal(['secret-abc']));
});

describe('when a prepared event has a byte array that changes after preparing', () => {
    const seen: unknown[] = [];
    let error: unknown;
    beforeEach(async () => {
        seen.length = 0;
        error = undefined;
        const { sequence } = a_prepared_sequence([], undefined, strategySeeing<ReceiptUploaded>(e => e.data?.[0], seen));
        const event = new ReceiptUploaded();
        try {
            const prepared = await sequence.prepare(event);
            event.data[0] = 99;
            await sequence.appendPrepared('source', prepared);
        } catch (e) { error = e; }
    });
    it('should not throw', () => (error === undefined).should.be.true);
    it('should not share the caller\'s buffer with the strategy', () => seen.should.not.include(99));
});

describe('when a strategy mutates its event and the same preparation is appended again', () => {
    const seen: unknown[] = [];
    beforeEach(async () => {
        seen.length = 0;
        const strategy = strategySeeing<InvoiceIssued>(e => e.nested.items.join(','), seen, e => { e.nested.items.push('b'); });
        const { sequence } = a_prepared_sequence([], undefined, strategy);
        const prepared = await sequence.prepare(new InvoiceIssued());
        await sequence.appendPrepared('source', prepared);
        await sequence.appendPrepared('source', prepared);
    });
    it('should show each append the captured values', () => seen.should.deep.equal(['a', 'a']));
});

describe('when the caller edits the event while an enrichment provider is paused', () => {
    const seen: unknown[] = [];
    let content: string;
    let wire: { Content: string };
    beforeEach(async () => {
        seen.length = 0;
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const provider: EventEnrichmentProvider = async content => { await gate; content.added = true; };
        const { sequence, append } = a_prepared_sequence([provider], undefined, strategySeeing<OrderConfirmed>(e => e.label, seen));
        const event = new OrderConfirmed('before');
        const pending = sequence.prepare(event);
        event.label = 'after';
        release();
        const prepared = await pending;
        content = prepared.content;
        await sequence.appendPrepared('source', prepared);
        wire = append.mock.calls[0][0];
    });
    it('should give the strategy the pre-edit value', () => seen.should.deep.equal(['before']));
    it('should send the pre-edit content', () => JSON.parse(wire.Content).label.should.equal('before'));
    it('should keep the prepared content', () => wire.Content.should.equal(content));
});

describe('when the caller edits the subject while an enrichment provider is paused', () => {
    let preparedSubject: string | undefined;
    let wire: { Subject: string };
    beforeEach(async () => {
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        const provider: EventEnrichmentProvider = async content => { await gate; content.added = true; };
        const { sequence, append } = a_prepared_sequence([provider]);
        const event = new MembershipGranted('before');
        const pending = sequence.prepare(event);
        event.personId = 'after';
        release();
        const prepared = await pending;
        preparedSubject = prepared.subject;
        await sequence.appendPrepared('source', prepared);
        wire = append.mock.calls[0][0];
    });
    it('should keep the pre-edit subject', () => preparedSubject!.should.equal('before'));
    it('should send the pre-edit subject', () => wire.Subject.should.equal('before'));
});

describe('when preparing an event', () => {
    let event: InvoiceIssued;
    beforeEach(async () => {
        const { sequence } = a_prepared_sequence();
        event = new InvoiceIssued();
        await sequence.prepare(event);
    });
    it('should not freeze the event', () => Object.isFrozen(event).should.be.false);
    it('should not freeze nested objects', () => Object.isFrozen(event.nested).should.be.false);
    it('should not freeze nested collections', () => Object.isFrozen(event.nested.items).should.be.false);
});
