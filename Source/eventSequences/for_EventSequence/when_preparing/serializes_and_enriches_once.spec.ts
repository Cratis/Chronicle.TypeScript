// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import { EventSequenceNumber } from '../../index.js';
import { a_prepared_sequence, PreparedOrder, verified } from '../given_a_prepared_sequence.fixture.js';

chai.should();

describe('when preparing an event and then appending and verifying it', () => {
    const provider = vi.fn((content: Record<string, unknown>) => { content.added = 'by provider'; });
    let event: PreparedOrder;
    let content: string;
    let contexts: { eventSourceId: string }[];
    let wire: { append: { Content: string }; verify: { Content: string } };
    beforeEach(async () => {
        provider.mockClear();
        event = new PreparedOrder();
        const { sequence, append, verifyContent } = a_prepared_sequence([provider], verified(1));
        const prepared = await sequence.prepare(event);
        content = prepared.content;
        event.value = 'mutated';
        await sequence.appendPrepared('source', prepared);
        await sequence.verifyContent(new EventSequenceNumber(7n), prepared);
        contexts = provider.mock.calls.map(call => (call as unknown as [unknown, { eventSourceId: string }])[1]);
        wire = { append: append.mock.calls[0][0], verify: verifyContent.mock.calls[0][0] };
    });
    it('should run the providers once', () => provider.mock.calls.should.have.lengthOf(1));
    it('should give providers an empty event source', () => contexts[0].eventSourceId.should.equal(''));
    it('should capture the enriched content before the event changes', () =>
        JSON.parse(content).should.deep.equal({ value: 'original', added: 'by provider' }));
    it('should send the captured content on append', () => wire.append.Content.should.equal(content));
    it('should send the captured content on verification', () => wire.verify.Content.should.equal(content));
});

describe('when preparing an event that is not decorated', () => {
    let error: Error | undefined;
    beforeEach(async () => {
        const { sequence } = a_prepared_sequence();
        try { await sequence.prepare({}); } catch (e) { error = e as Error; }
    });
    it('should be rejected', () => error!.should.be.instanceOf(TypeError));
});
