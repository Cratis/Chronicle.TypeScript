// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceState as ContractOccurrenceState } from '@cratis/chronicle.contracts';
import { chai, describe, it } from 'vitest';
import { ChronicleCallFailed } from '../../connection/callResults.js';
import { OccurrencesNotSupported } from '../OccurrencesNotSupported.js';
import { OccurrenceState } from '../OccurrenceState.js';
import { TriggerNotValid } from '../TriggerNotValid.js';
import { a_kernel_occurrences_service, anOccurrence, observed } from './given/a_kernel_occurrences_service.js';

chai.should();

// The fake stream and capability check need only microtasks to react to cancellation.
function beforeNextTurn<T>(pending: Promise<T>): Promise<T | string> {
    return Promise.race([pending, new Promise<string>(resolve => setImmediate(resolve, 'still pending'))]);
}

describe('when observing the occurrences of a trigger', () => {
    it('should yield each snapshot and close the stream when iteration ends', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.stream.push(observed(anOccurrence()));
        kernel.stream.push(observed(anOccurrence({ State: ContractOccurrenceState.Completed }), anOccurrence({ Id: 'occurrence-2' })));
        const states: OccurrenceState[][] = [];
        for await (const snapshots of kernel.occurrences.observeOccurrences('order-placed', { limit: 10 })) {
            states.push(snapshots.map(_ => _.state));
            if (states.length === 2) break;
        }
        states.should.deep.equal([[OccurrenceState.pending], [OccurrenceState.completed, OccurrenceState.pending]]);
        kernel.stream.closed.should.be.true;
        kernel.calls.should.deep.equal([{
            operation: 'observeOccurrences',
            request: { EventStore: 'store', Namespace: 'tenant-a', Trigger: 'order-placed', ApplicationScope: false, WakeOnly: false, Limit: 10 }
        }]);
    });
});

describe('when stopping an observation with a pending read', () => {
    it.each(['return', 'caller abort'])('should cancel the stream and finish reading on %s', async stop => {
        const kernel = new a_kernel_occurrences_service();
        const controller = new AbortController();
        const iterator = kernel.occurrences.observeOccurrences('order-placed', { signal: controller.signal })[Symbol.asyncIterator]();
        const next = iterator.next();
        const signal = await kernel.stream.reading;

        const returned = stop === 'return' ? iterator.return!() : undefined;
        if (stop === 'caller abort') controller.abort();

        (await beforeNextTurn(returned ?? next)).should.deep.equal({ done: true, value: undefined });
        (signal?.aborted ?? false).should.be.true;
        (await beforeNextTurn(next)).should.deep.equal({ done: true, value: undefined });
        (await beforeNextTurn(iterator.next())).should.deep.equal({ done: true, value: undefined });
    });
});

describe('when returning while the capability check is pending', () => {
    it('should finish without waiting for the check or opening a stream', async () => {
        const kernel = new a_kernel_occurrences_service();
        let started!: () => void;
        const checking = new Promise<void>(resolve => { started = resolve; });
        let resolveCheck!: (supported: boolean) => void;
        const capabilityCheck = new Promise<boolean>(resolve => { resolveCheck = resolve; });
        kernel.connection.hasKernelCapability = () => {
            started();
            return capabilityCheck;
        };
        const iterator = kernel.occurrences.observeOccurrences('order-placed')[Symbol.asyncIterator]();
        const next = iterator.next();
        await checking;

        (await beforeNextTurn(iterator.return!())).should.deep.equal({ done: true, value: undefined });
        (await beforeNextTurn(next)).should.deep.equal({ done: true, value: undefined });
        resolveCheck(true);
        await new Promise(resolve => setImmediate(resolve));
        kernel.calls.should.be.empty;
        (await beforeNextTurn(iterator.next())).should.deep.equal({ done: true, value: undefined });
    });
});

describe('when aborting an observation that is waiting for a change', () => {
    it('should end iteration quietly and close the stream', async () => {
        const kernel = new a_kernel_occurrences_service();
        const controller = new AbortController();
        kernel.stream.push(observed(anOccurrence()));
        const received: number[] = [];
        for await (const snapshots of kernel.occurrences.observeOccurrences('order-placed', { signal: controller.signal })) {
            received.push(snapshots.length);
            controller.abort();
        }
        received.should.deep.equal([1]);
        kernel.stream.closed.should.be.true;
    });
});

describe('when aborting an observation while the capability check is pending', () => {
    it.each([
        ['later fails', (settle: { resolve(value: boolean): void; reject(error: Error): void }) => settle.reject(new Error('kernel unreachable'))],
        ['later succeeds', (settle: { resolve(value: boolean): void; reject(error: Error): void }) => settle.resolve(true)]
    ])('should end iteration quietly without opening a stream when the check %s', async (_, settleCheck) => {
        const kernel = new a_kernel_occurrences_service();
        let settle!: { resolve(value: boolean): void; reject(error: Error): void };
        kernel.capabilityCheck = new Promise<boolean>((resolve, reject) => settle = { resolve, reject });
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on('unhandledRejection', onUnhandled);
        try {
            const controller = new AbortController();
            const iterator = kernel.occurrences.observeOccurrences('order-placed', { signal: controller.signal })[Symbol.asyncIterator]();
            const next = iterator.next();
            await new Promise(resolve => setImmediate(resolve));
            controller.abort();
            (await next).should.deep.equal({ done: true, value: undefined });
            settleCheck(settle);
            await new Promise(resolve => setImmediate(resolve));
            await new Promise(resolve => setImmediate(resolve));
            kernel.stream.opened.should.be.false;
            unhandled.should.be.empty;
        } finally {
            process.off('unhandledRejection', onUnhandled);
        }
    });

    it.each([0, 1].flatMap(ticks => [true, false].map(supported => [ticks, supported] as const)))(
        'should end iteration quietly when the signal aborts %i microtasks after the check answers %s, before the preflight continues', async (ticks, supported) => {
            const kernel = new a_kernel_occurrences_service();
            let resolveCheck!: (value: boolean) => void;
            kernel.capabilityCheck = new Promise<boolean>(resolve => resolveCheck = resolve);
            const controller = new AbortController();
            const next = kernel.occurrences.observeOccurrences('order-placed', { signal: controller.signal })[Symbol.asyncIterator]().next();
            await new Promise(resolve => setImmediate(resolve));
            resolveCheck(supported);
            for (let tick = 0; tick < ticks; tick++) await Promise.resolve();
            controller.abort();
            (await next).should.deep.equal({ done: true, value: undefined });
            kernel.stream.opened.should.be.false;
        });

    it('should not check the capability when the signal is already aborted', async () => {
        const kernel = new a_kernel_occurrences_service();
        let checked = false;
        kernel.connection.hasKernelCapability = async () => { checked = true; return true; };
        const controller = new AbortController();
        controller.abort();
        const received: unknown[] = [];
        for await (const snapshots of kernel.occurrences.observeOccurrences('order-placed', { signal: controller.signal })) received.push(snapshots);
        received.should.be.empty;
        checked.should.be.false;
        kernel.stream.opened.should.be.false;
    });
});

describe('when an observed snapshot is a failure', () => {
    it('should throw and close the stream', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.stream.push({ ...observed(), IsAuthorized: false });
        const iterate = async () => {
            for await (const _ of kernel.occurrences.observeOccurrences('order-placed')) { /* never yields */ }
        };
        (await iterate().catch(caught => caught)).should.be.instanceOf(ChronicleCallFailed);
        kernel.stream.closed.should.be.true;
    });
});

describe('when observing occurrences that cannot be observed', () => {
    it.each([
        ['a blank trigger', '', {}, TriggerNotValid],
        ['a negative limit', 'order-placed', { limit: -1 }, RangeError],
        ['a fractional limit', 'order-placed', { limit: 1.5 }, RangeError]
    ])('should refuse %s before opening a stream', (_, trigger, options, expected) => {
        const kernel = new a_kernel_occurrences_service();
        (() => kernel.occurrences.observeOccurrences(trigger, options)).should.throw(expected);
        kernel.stream.opened.should.be.false;
    });

    it('should refuse during iteration without opening a stream when occurrence support is not advertised', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = ['effect-receipts'];
        const iterator = kernel.occurrences.observeOccurrences('order-placed')[Symbol.asyncIterator]();
        (await iterator.next().catch(caught => caught)).should.be.instanceOf(OccurrencesNotSupported);
        kernel.stream.opened.should.be.false;
    });
});
