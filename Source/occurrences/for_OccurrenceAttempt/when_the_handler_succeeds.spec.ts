// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceLeaseResult } from '@cratis/chronicle.contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { OccurrenceKind } from '../OccurrenceKind.js';
import { TriggerNotValid } from '../TriggerNotValid.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when the handler succeeds', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should hand the parsed payload and the claim to the handler and complete with the claim epoch', async () => {
        const kernel = new a_delivery_kernel();
        const handler = aHandler();

        await new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type).run(aClaim(), performance.now(), new AbortController().signal);

        expect(handler.received).toHaveLength(1);
        expect(handler.received[0].trigger).toEqual({ orderId: 'o-1' });
        expect(handler.received[0].context).toMatchObject({
            id: 'occurrence-1',
            trigger: 'order-placed',
            kind: OccurrenceKind.application,
            attempt: 1,
            namespace: 'tenant-a',
            recordedAt: new Date('2026-01-02T03:04:05.000Z'),
            lease: { occurrenceId: 'occurrence-1', epoch: 7n }
        });
        expect(kernel.calls).toEqual([{
            operation: 'completeOccurrence',
            request: { EventStore: 'store', Namespace: 'tenant-a', ApplicationScope: false, Trigger: 'order-placed', OccurrenceId: 'occurrence-1', Epoch: 7n }
        }]);
    });

    it.each([OccurrenceLeaseResult.Updated, OccurrenceLeaseResult.AlreadyCompleted, OccurrenceLeaseResult.OccurrenceLeaseLost])(
        'should accept the completion status %s', async status => {
            const kernel = new a_delivery_kernel();
            kernel.completion = status;
            await new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, aHandler().type).run(aClaim(), performance.now(), new AbortController().signal);
            expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(1);
        });

    it('should refuse a completion status it does not know', async () => {
        const kernel = new a_delivery_kernel();
        kernel.completion = 99 as OccurrenceLeaseResult;
        await expect(new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, aHandler().type)
            .run(aClaim(), performance.now(), new AbortController().signal)).rejects.toBeInstanceOf(TriggerNotValid);
    });
});
