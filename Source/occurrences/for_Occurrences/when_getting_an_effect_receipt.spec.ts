// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectOutcome as ContractEffectOutcome } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { Appended } from '../Appended.js';
import { EffectKey } from '../EffectKey.js';
import { EffectReceiptNotValid } from '../EffectReceiptNotValid.js';
import { EffectReceiptsNotSupported } from '../EffectReceiptsNotSupported.js';
import type { EffectReceipt } from '../EffectReceipt.js';
import { NoEvents } from '../NoEvents.js';
import { Refused } from '../Refused.js';
import { a_kernel_occurrences_service, aReceipt, key, recordedAt } from './given/a_kernel_occurrences_service.js';

const should = chai.should();

describe('when getting a recorded effect receipt', () => {
    let kernel: a_kernel_occurrences_service;
    let receipt: EffectReceipt | undefined;
    beforeEach(async () => {
        kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Response: '{"reservation":"r-1"}' });
        receipt = await kernel.occurrences.getEffectReceipt(key);
    });

    it('should ask for the effect in the bound namespace', () => kernel.calls.should.deep.equal([{
        operation: 'get',
        request: { EventStore: 'store', Namespace: 'tenant-a', OccurrenceId: 'occurrence-1', EffectKey: 'reserve-stock' }
    }]));
    it('should return the recorded outcome', () => receipt!.outcome.should.be.instanceOf(NoEvents));
    it('should return the recorded response', () => receipt!.response!.should.deep.equal({ reservation: 'r-1' }));
    it('should identify the lease that wrote it', () => receipt!.writtenBy.should.deep.equal({ occurrenceId: 'occurrence-1', epoch: 2n }));
    it('should return when it was recorded', () => receipt!.recordedAt.toISOString().should.equal(recordedAt));
});

describe('when getting an effect receipt of each outcome', () => {
    it('should return the appended events', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Outcome: ContractEffectOutcome.Appended, EventSequenceId: 'event-log', FirstSequenceNumber: 4n, LastSequenceNumber: 6n });
        const outcome = (await kernel.occurrences.getEffectReceipt(key))!.outcome as Appended;
        outcome.should.deep.equal(new Appended('event-log', 4n, 6n));
    });

    it('should return appended events at the first position of a sequence', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Outcome: ContractEffectOutcome.Appended, EventSequenceId: 'event-log', FirstSequenceNumber: 0n, LastSequenceNumber: 0n });
        const outcome = (await kernel.occurrences.getEffectReceipt(key))!.outcome as Appended;
        outcome.should.deep.equal(new Appended('event-log', 0n, 0n));
    });

    it('should return the refusal reasons', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Outcome: ContractEffectOutcome.Refused, Reasons: ['out of stock'] });
        const outcome = (await kernel.occurrences.getEffectReceipt(key))!.outcome as Refused;
        outcome.reasons.should.deep.equal(['out of stock']);
    });
});

describe('when getting an effect receipt that was never recorded', () => {
    it.each([
        ['no receipt', undefined],
        ['an empty receipt', aReceipt({ Id: '' })]
    ])('should return nothing for %s', async (_, answer) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = answer;
        should.not.exist(await kernel.occurrences.getEffectReceipt(key));
    });
});

describe('when getting an effect receipt with an empty response', () => {
    it('should return no response', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Response: '' });
        const receipt = await kernel.occurrences.getEffectReceipt(key);
        should.equal(receipt!.response, undefined);
    });
});

describe('when the kernel answers with a receipt it cannot have recorded for the effect', () => {
    it.each([
        ['another effect', aReceipt({ Id: 'effect:00' })],
        ['another occurrence', aReceipt({ OccurrenceId: 'occurrence-2' })],
        ['a negative epoch', aReceipt({ Epoch: -1n })],
        ['an appended outcome with an empty sequence ID', aReceipt({ Outcome: ContractEffectOutcome.Appended, EventSequenceId: '', FirstSequenceNumber: 1n, LastSequenceNumber: 2n })],
        ['an appended outcome with a blank sequence ID', aReceipt({ Outcome: ContractEffectOutcome.Appended, EventSequenceId: '\u0085', FirstSequenceNumber: 1n, LastSequenceNumber: 2n })],
        ['a response that is not JSON', aReceipt({ Response: '{not json' })],
        ['an unknown outcome', aReceipt({ Outcome: 99 as ContractEffectOutcome })]
    ])('should refuse %s', async (_, answer) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = answer;
        (await kernel.occurrences.getEffectReceipt(key).catch(caught => caught)).should.be.instanceOf(EffectReceiptNotValid);
    });
});

describe('when getting an effect receipt from a kernel without receipt support', () => {
    it('should refuse without calling the kernel when the capability is not advertised', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = [];
        (await kernel.occurrences.getEffectReceipt(key).catch(caught => caught)).should.be.instanceOf(EffectReceiptsNotSupported);
        kernel.calls.should.be.empty;
    });

    it('should refuse when the kernel does not implement the call', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.unimplemented = true;
        (await kernel.occurrences.getEffectReceipt(key).catch(caught => caught)).should.be.instanceOf(EffectReceiptsNotSupported);
    });
});

describe('when getting the receipt of an invalid effect key', () => {
    it.each([
        ['a blank occurrence', new EffectKey(' ', 'reserve-stock', { occurrenceId: ' ', epoch: 0n })],
        ['a blank effect name', new EffectKey('occurrence-1', '', { occurrenceId: 'occurrence-1', epoch: 0n })],
        ['a lease of another occurrence', new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-2', epoch: 0n })],
        ['a negative lease epoch', new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: -1n })],
        ['a lease epoch beyond a signed 64-bit integer', new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 2n ** 63n })],
        ['an occurrence of .NET-only whitespace', new EffectKey('\u0085', 'reserve-stock', { occurrenceId: '\u0085', epoch: 0n })],
        ['an effect name of line and paragraph separators', new EffectKey('occurrence-1', '\u2028\u2029', { occurrenceId: 'occurrence-1', epoch: 0n })]
    ])('should refuse %s without calling the kernel', async (_, invalid) => {
        const kernel = new a_kernel_occurrences_service();
        (await kernel.occurrences.getEffectReceipt(invalid).catch(caught => caught)).should.be.instanceOf(EffectReceiptNotValid);
        kernel.calls.should.be.empty;
    });
});

describe('when getting the receipt of an effect named by a character .NET does not count as whitespace', () => {
    it('should ask the kernel', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.receipt = undefined;
        await kernel.occurrences.getEffectReceipt(new EffectKey('occurrence-1', '\uFEFF', { occurrenceId: 'occurrence-1', epoch: 0n }));
        kernel.calls.should.have.length(1);
    });
});
