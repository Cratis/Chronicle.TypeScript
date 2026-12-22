// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectOutcome as ContractEffectOutcome, EffectReceiptStatus as ContractEffectReceiptStatus } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { Appended } from '../Appended.js';
import { EffectReceiptMissing } from '../EffectReceiptMissing.js';
import { EffectReceiptNotValid } from '../EffectReceiptNotValid.js';
import { EffectReceiptResponseTooLarge } from '../EffectReceiptResponseTooLarge.js';
import type { EffectReceiptResult } from '../EffectReceiptResult.js';
import { EffectReceiptsNotSupported } from '../EffectReceiptsNotSupported.js';
import { EffectReceiptStatus } from '../EffectReceiptStatus.js';
import { NoEvents } from '../NoEvents.js';
import { Refused } from '../Refused.js';
import { a_kernel_occurrences_service, aReceipt, key } from './given/a_kernel_occurrences_service.js';

chai.should();

describe('when recording a refused effect', () => {
    let kernel: a_kernel_occurrences_service;
    let result: EffectReceiptResult;
    beforeEach(async () => {
        kernel = new a_kernel_occurrences_service();
        kernel.receipt = aReceipt({ Outcome: ContractEffectOutcome.Refused, Reasons: ['out of stock'], Epoch: 3n, Response: '{"retry":false}' });
        result = await kernel.occurrences.recordEffectReceipt(key, new Refused(['out of stock']), { retry: false });
    });

    it('should record the refusal, its reasons and its response under the lease', () => kernel.calls.should.deep.equal([{
        operation: 'record',
        request: {
            EventStore: 'store',
            Namespace: 'tenant-a',
            EffectReceipt: { OccurrenceId: 'occurrence-1', EffectKey: 'reserve-stock', Epoch: 3n, Response: '{"retry":false}' },
            Outcome: ContractEffectOutcome.Refused,
            Reasons: ['out of stock']
        }
    }]));
    it('should say this attempt recorded it', () => result.status.should.equal(EffectReceiptStatus.recorded));
    it('should return the recorded receipt', () => result.receipt.outcome.should.deep.equal(new Refused(['out of stock'])));
});

describe('when recording an effect another attempt already recorded', () => {
    let result: EffectReceiptResult;
    beforeEach(async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.status = ContractEffectReceiptStatus.EFFECT_RECEIPT_STATUS_AlreadyRecorded;
        kernel.receipt = aReceipt({ Response: '{"reservation":"winner"}' });
        result = await kernel.occurrences.recordEffectReceipt(key, new NoEvents(), { reservation: 'loser' });
    });

    it('should say it was already recorded', () => result.status.should.equal(EffectReceiptStatus.alreadyRecorded));
    it('should return the winning response', () => (result.receipt.response as object).should.deep.equal({ reservation: 'winner' }));
});

describe('when recording an effect without a response', () => {
    it('should send no response', async () => {
        const kernel = new a_kernel_occurrences_service();
        await kernel.occurrences.recordEffectReceipt(key, new NoEvents());
        (kernel.calls[0].request as { EffectReceipt: { Response: string } }).EffectReceipt.Response.should.equal('');
    });
});

describe('when recording an effect receipt that cannot be recorded', () => {
    it.each([
        ['an appended outcome', () => new Appended('event-log', 1n, 1n), undefined, EffectReceiptNotValid],
        ['a response over 64 KiB of UTF-8', () => new NoEvents(), 'ø'.repeat(32 * 1024), EffectReceiptResponseTooLarge],
        ['a response that is not JSON', () => new NoEvents(), () => undefined, EffectReceiptNotValid],
        ['a circular response', () => new NoEvents(), circular(), EffectReceiptNotValid],
        ['a response with a BigInt value', () => new NoEvents(), { id: 1n }, EffectReceiptNotValid],
        ['a response whose toJSON throws', () => new NoEvents(), { toJSON: () => { throw new Error('no'); } }, EffectReceiptNotValid],
        ['a refusal whose reasons are not strings', () => new Refused([1] as unknown as string[]), undefined, EffectReceiptNotValid]
    ])('should refuse %s without calling the kernel', async (_, outcome, response, expected) => {
        const kernel = new a_kernel_occurrences_service();
        (await kernel.occurrences.recordEffectReceipt(key, outcome(), response).catch(caught => caught)).should.be.instanceOf(expected);
        kernel.calls.should.be.empty;
    });

    it.each(['command response', 'nested receipt'])('should identify the missing receipt in a successful reply without the %s', async missing => {
        const kernel = new a_kernel_occurrences_service();
        if (missing === 'command response') kernel.omitCommandResponse = true;
        else kernel.receipt = undefined;
        (await kernel.occurrences.recordEffectReceipt(key, new NoEvents()).catch(caught => caught)).should.be.instanceOf(EffectReceiptMissing);
    });

    it('should refuse an unknown status from the kernel', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.status = 99 as ContractEffectReceiptStatus;
        (await kernel.occurrences.recordEffectReceipt(key, new NoEvents()).catch(caught => caught)).should.be.instanceOf(EffectReceiptNotValid);
    });
});

describe('when recording an effect receipt on a kernel without receipt support', () => {
    it('should refuse without calling the kernel when the capability is not advertised', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = ['occurrences'];
        (await kernel.occurrences.recordEffectReceipt(key, new NoEvents()).catch(caught => caught)).should.be.instanceOf(EffectReceiptsNotSupported);
        kernel.calls.should.be.empty;
    });

    it('should refuse when the kernel does not implement the call', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.unimplemented = true;
        (await kernel.occurrences.recordEffectReceipt(key, new NoEvents()).catch(caught => caught)).should.be.instanceOf(EffectReceiptsNotSupported);
    });
});

function circular(): object {
    const value: { self?: object } = {};
    value.self = value;
    return value;
}
