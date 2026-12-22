// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectOutcome, EventSequencesDefinition, type AppendManyForEventSourcesRequest, type AppendManyResponse } from '@cratis/chronicle.contracts';
import { Guid } from '@cratis/fundamentals';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { EventSequence } from '../../../eventSequences/EventSequence.js';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { NamedTag } from '../../../events/NamedTag.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import type { IEventStore } from '../../../IEventStore.js';
import { Appended } from '../../../occurrences/Appended.js';
import { EffectKey } from '../../../occurrences/EffectKey.js';
import { EffectReceiptMissing } from '../../../occurrences/EffectReceiptMissing.js';
import { EffectReceiptNotValid } from '../../../occurrences/EffectReceiptNotValid.js';
import { EffectReceiptsNotSupported } from '../../../occurrences/EffectReceiptsNotSupported.js';
import { EffectReceiptStatus } from '../../../occurrences/EffectReceiptStatus.js';
import { NoEvents } from '../../../occurrences/NoEvents.js';
import type { IUnitOfWorkManager } from '../../IUnitOfWorkManager.js';
import { UnitOfWork } from '../../UnitOfWork.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

@eventType('stock-reserved-for-occurrence')
class StockReserved {}

const log = EventSequenceId.eventLog;
const key = new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 3n });
const durable = {
    Id: key.value, OccurrenceId: key.occurrence, Epoch: 2n,
    Outcome: EffectOutcome.Appended, EventSequenceId: log.value, FirstSequenceNumber: 0n, LastSequenceNumber: 0n,
    Reasons: [], Response: '{"winner":true}', RecordedAt: { Value: '2026-01-02T03:04:05.000Z' }
};

function given(overrides: Partial<AppendManyResponse> = {}) {
    const append = vi.fn(async (_request: AppendManyForEventSourcesRequest) => ({
        Response: { IsSuccess: true, SequenceNumbers: [0n], EffectReceipt: durable, ...overrides }
    }));
    const namedAppend = vi.fn(async (_request: AppendManyForEventSourcesRequest) => ({ Response: { IsSuccess: true, SequenceNumbers: [0n], EffectReceipt: durable } }));
    const plainAppend = vi.fn();
    const capability = vi.fn(async () => true);
    const noEvents = { status: EffectReceiptStatus.recorded, receipt: { outcome: new NoEvents() } };
    const record = vi.fn(async () => noEvents);
    const transport = {
        hasKernelCapability: capability,
        eventSequences: { appendManyForEventSources: plainAppend },
        receiptedEventSequences: { appendManyForEventSources: append, appendManyForEventSourcesWithNamedTags: namedAppend }
    };
    const sequence = (id: EventSequenceId) => new EventSequence(id, 'store', 'ns', transport as unknown as ChronicleConnection, {} as IUnitOfWorkManager);
    const store = {
        name: { value: 'store' }, namespace: { value: 'ns' }, eventLog: sequence(log), getEventSequence: sequence,
        occurrences: { recordEffectReceipt: record }
    } as unknown as IEventStore;
    const unit = new UnitOfWork(Guid.create(), vi.fn(), store);
    return { unit, append, namedAppend, plainAppend, record, capability, transport, noEvents,
        stage: (id = log) => unit.addEvent(id, 'stock', new StockReserved()) };
}

describe('committing a unit of work with an effect receipt', () => {
    it('sends the events and receipt in one request and exposes the durable result', async () => {
        const { unit, append, plainAppend, record, stage } = given();
        unit.useEffectReceipt(key, { winner: false });
        unit.useEffectReceipt(key, { replacement: true });
        stage();
        await unit.commit();
        expect(append).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            Events: [expect.objectContaining({ EventSourceId: 'stock' })],
            EffectReceipt: { OccurrenceId: 'occurrence-1', EffectKey: 'reserve-stock', Epoch: 3n, Response: '{"replacement":true}' }
        }));
        expect(plainAppend).not.toHaveBeenCalled();
        expect(record).not.toHaveBeenCalled();
        expect(unit.isSuccess).toBe(true);
        expect(unit.effectReceipt).toMatchObject({ status: EffectReceiptStatus.recorded, receipt: { response: { winner: true } } });
    });

    it('round-trips a unit of work receipt through the append RPC wire contract', async () => {
        const { unit, append, stage } = given();
        const { requestType, responseType } = EventSequencesDefinition.methods.appendManyForEventSources;
        const epoch = 9_007_199_254_740_993n;
        const position = 9_007_199_254_740_995n;
        const effect = new EffectKey(key.occurrence, key.name, { occurrenceId: key.occurrence, epoch });
        const kernelReply = responseType.fromPartial({
            IsAuthorized: true,
            Response: {
                IsSuccess: true, SequenceNumbers: [position],
                EffectReceipt: { ...durable, Epoch: epoch, FirstSequenceNumber: position, LastSequenceNumber: position }
            }
        });
        append.mockResolvedValueOnce({ Response: responseType.decode(responseType.encode(kernelReply).finish()).Response! });
        unit.useEffectReceipt(effect, { winner: false });
        stage();

        await unit.commit();

        const request = requestType.fromPartial(append.mock.calls[0][0]);
        const wireRequest = requestType.decode(requestType.encode(request).finish());
        expect(wireRequest).toMatchObject({ EventStore: 'store', Namespace: 'ns', EventSequenceId: log.value, Events: [{ EventSourceId: 'stock' }] });
        expect(wireRequest.EffectReceipt).toEqual({ OccurrenceId: 'occurrence-1', EffectKey: 'reserve-stock', Epoch: epoch, Response: '{"winner":false}' });
        expect(unit.effectReceipt).toMatchObject({
            status: EffectReceiptStatus.recorded,
            receipt: { writtenBy: { occurrenceId: 'occurrence-1', epoch }, outcome: new Appended(log.value, position, position), response: { winner: true } }
        });
    });

    it('preserves named tags in the same atomic request as the receipt', async () => {
        const { unit, append, namedAppend, record } = given();
        unit.useEffectReceipt(key);
        unit.addEvent(log, 'stock', new StockReserved(), { namedTags: [new NamedTag('operation', 'reserve')] });
        await unit.commit();
        expect(namedAppend).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            Events: [expect.objectContaining({ NamedTags: [{ Name: 'operation', Value: 'reserve' }] })],
            EffectReceipt: expect.objectContaining({ EffectKey: key.name })
        }));
        expect(append).not.toHaveBeenCalled();
        expect(record).not.toHaveBeenCalled();
    });

    it.each([false, true])('validates enrolled guards with the receipt and no events (stale: %s)', async stale => {
        const { unit, store, read, append } = await a_unit_of_work_with_decision_reads();
        const { transport } = given();
        const guardAppend = vi.fn(async (_request: AppendManyForEventSourcesRequest) => ({ Response: stale ? {
            IsSuccess: false, SequenceNumbers: [], ConcurrencyViolations: [{
                EventSourceId: 'stock', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 5n, ConflictingEventTypeId: '', ConflictingSequenceNumber: 0n
            }]
        } : { IsSuccess: true, SequenceNumbers: [], EffectReceipt: { ...durable, Outcome: EffectOutcome.NoEvents } } }));
        // Keep the existing fixture's decision read tied to the event log and its transport generation.
        Reflect.set(Reflect.get(store.eventLog as EventSequence, '_connection'), 'receiptedEventSequences', {
            ...transport.receiptedEventSequences, appendManyForEventSources: guardAppend
        });
        unit.useEffectReceipt(key);
        unit.addDecisionRead(await read());
        await unit.commit();
        expect(guardAppend).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            Events: [], ConcurrencyScopes: [expect.any(Object)], EffectReceipt: expect.objectContaining({ EffectKey: key.name })
        }));
        expect(append).not.toHaveBeenCalled();
        expect(unit.isSuccess).toBe(!stale);
        if (stale) {
            expect(unit.effectReceipt).toBeUndefined();
            expect(unit.getConcurrencyViolations()).toHaveLength(1);
        } else expect(unit.effectReceipt?.receipt.outcome).toBeInstanceOf(NoEvents);
    });

    it('uses the receipt-only operation when there are no events or guards', async () => {
        const { unit, record, append, noEvents } = given();
        unit.useEffectReceipt(key, { nothing: true });
        await unit.commit();
        expect(record).toHaveBeenCalledExactlyOnceWith(key, expect.any(NoEvents), { nothing: true });
        expect(append).not.toHaveBeenCalled();
        expect(unit.effectReceipt).toBe(noEvents);
    });

    it.each(['a second sequence', 'a scheduled append'])('refuses %s before writing any part of the effect', async obstruction => {
        const { unit, stage, append, plainAppend, record } = given();
        unit.useEffectReceipt(key);
        stage();
        if (obstruction === 'a second sequence') stage(new EventSequenceId('secondary'));
        else unit.addScheduledEvent(log, { key: 'scheduled', eventSourceId: 'stock', event: new StockReserved(), due: new Date('2030-01-01') });
        await expect(unit.commit()).rejects.toBeInstanceOf(EffectReceiptNotValid);
        expect(append).not.toHaveBeenCalled();
        expect(plainAppend).not.toHaveBeenCalled();
        expect(record).not.toHaveBeenCalled();
    });

    it('does not let another effect replace the key', () => {
        const { unit } = given();
        unit.useEffectReceipt(key);
        expect(() => unit.useEffectReceipt(new EffectKey(key.occurrence, 'other', key.writtenBy)))
            .toThrow(expect.objectContaining({ name: 'UnitOfWorkEffectReceiptAlreadySet' }));
    });

    it.each(['capability', 'RPC'])('does not fall back to a normal append without the %s', async missing => {
        const { unit, stage, append, plainAppend, capability, transport } = given();
        if (missing === 'capability') capability.mockResolvedValue(false);
        else Reflect.deleteProperty(transport.receiptedEventSequences, 'appendManyForEventSources');
        unit.useEffectReceipt(key);
        stage();
        await expect(unit.commit()).rejects.toBeInstanceOf(EffectReceiptsNotSupported);
        expect(append).not.toHaveBeenCalled();
        expect(plainAppend).not.toHaveBeenCalled();
    });

    it('returns the original receipt without attributing the losing event to the append', async () => {
        const { unit, append, stage } = given({ EffectAlreadyRecorded: true, SequenceNumbers: [] });
        unit.useEffectReceipt(key);
        stage();
        await unit.commit();
        expect(append).toHaveBeenCalledTimes(1);
        expect(unit.isSuccess).toBe(true);
        expect(unit.effectReceipt).toMatchObject({ status: EffectReceiptStatus.alreadyRecorded, receipt: { writtenBy: { epoch: 2n } } });
        expect(unit.getAppendResults()).toEqual([]);
    });

    it('distinguishes a missing receipt in a successful append reply from an invalid receipt', async () => {
        const { unit, stage, append, record } = given({ EffectReceipt: undefined });
        unit.useEffectReceipt(key);
        stage();
        await expect(unit.commit()).rejects.toBeInstanceOf(EffectReceiptMissing);
        expect(unit.isSuccess).toBe(false);
        expect(append).toHaveBeenCalledTimes(1);
        expect(record).not.toHaveBeenCalled();
    });
});
