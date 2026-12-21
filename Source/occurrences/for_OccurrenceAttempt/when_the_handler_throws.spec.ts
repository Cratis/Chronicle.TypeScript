// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when the handler throws', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([
        [new Error('boom'), 'Error: boom'],
        ['plain failure', 'plain failure']
    ])('should fail the occurrence once with the error and never complete it', async (thrown, expected) => {
        const kernel = new a_delivery_kernel();
        const handler = aHandler(() => { throw thrown; });

        await new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type).run(aClaim(), performance.now(), new AbortController().signal);

        expect(kernel.calls).toEqual([{
            operation: 'failOccurrence',
            request: { EventStore: 'store', Namespace: 'tenant-a', ApplicationScope: false, Trigger: 'order-placed', OccurrenceId: 'occurrence-1', Epoch: 7n, Error: expect.stringContaining(expected) }
        }]);
    });

    it('should fail an occurrence whose payload is not JSON without running the handler', async () => {
        const kernel = new a_delivery_kernel();
        const handler = aHandler();

        await new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type).run(aClaim({ Payload: '{not json' }), performance.now(), new AbortController().signal);

        expect(handler.received).toEqual([]);
        expect(kernel.calls.map(call => call.operation)).toEqual(['failOccurrence']);
    });
});
