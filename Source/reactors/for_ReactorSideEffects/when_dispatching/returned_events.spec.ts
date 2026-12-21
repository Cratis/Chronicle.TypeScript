// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash, randomUUID } from 'node:crypto';
import { AppendOutcome, type AppendManyForEventSources, type AppendManyOnce, type AppendOnce } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import { EventLog } from '../../../eventSequences/EventLog.js';
import type { EventContext } from '../../../events/EventContext.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import type { IUnitOfWorkManager } from '../../../transactions/IUnitOfWorkManager.js';
import { ReactorDelivery } from '../../ReactorDelivery.js';
import { dispatchReactorSideEffects } from '../../ReactorSideEffects.js';

@eventType('returned-event-for-reactor-effect-keys')
class ReturnedEvent {}

class ReturningReactor {}

const triggeredBy = { eventSourceId: 'trigger', eventStreamType: 'orders', eventStreamId: 'order-stream' } as EventContext;

function setup(supportsIdempotentAppends = true) {
    const append = vi.fn();
    const appendManyForEventSources = vi.fn(async (_request: AppendManyForEventSources) => ({ Response: { SequenceNumbers: [9n], IsSuccess: true } }));
    const appendOnce = vi.fn(async (_request: AppendOnce) => ({ Response: { SequenceNumber: 9n, Outcome: AppendOutcome.Committed } }));
    const appendManyOnce = vi.fn(async (_request: AppendManyOnce) => ({ Response: {
        SequenceNumbers: [9n, 10n, 11n], Outcomes: Array<AppendOutcome>(3).fill(AppendOutcome.Committed), IsSuccess: true
    } }));
    const connection = {
        transportGeneration: 1,
        hasKernelCapability: async (capability: string) => supportsIdempotentAppends && capability === 'idempotent-appends',
        eventSequences: { append, appendManyForEventSources, appendOnce, appendManyOnce }
    } as unknown as ChronicleConnection;
    const eventLog = new EventLog('store', 'tenant', connection, {} as IUnitOfWorkManager);
    const reactorId = randomUUID();
    const delivery = new ReactorDelivery(reactorId, 'store', 'tenant', 'inbox', 'trigger', 7n);
    const logger = { warn: vi.fn() };

    return {
        append, appendManyForEventSources, appendOnce, appendManyOnce, logger,
        dispatch: (result: unknown) => dispatchReactorSideEffects(eventLog, result, triggeredBy, ReturningReactor, 'store', 'tenant', undefined, { delivery, logger }),
        expectedKey: (index: number) => {
            const parts = [reactorId, 'store', 'tenant', 'inbox', 'trigger', '7', '0', 'returned', String(index)];
            return createHash('sha256').update(parts.map(part => `${part.length}:${part}|`).join(''), 'utf8').digest('hex').toUpperCase();
        }
    };
}

describe('when a reactor returns events without decision reads', () => {
    it('should resend the same key for a bare event after a lost reply and accept the already appended outcome', async () => {
        const context = setup();
        const lostReply = new Error('Deadline exceeded');
        context.appendOnce.mockRejectedValueOnce(lostReply).mockResolvedValueOnce({
            Response: { SequenceNumber: 9n, Outcome: AppendOutcome.AlreadyAppended }
        });

        const initialFailure = await context.dispatch(new ReturnedEvent()).catch(error => error);
        await context.dispatch(new ReturnedEvent());

        expect(context.appendOnce.mock.calls.map(([request]) => request.IdempotencyKey)).toEqual([context.expectedKey(0), context.expectedKey(0)]);
        expect(initialFailure).toBe(lostReply);
        expect(context.appendManyForEventSources).not.toHaveBeenCalled();
        expect(context.append).not.toHaveBeenCalled();
    });

    it('should index a mixed batch in return order across all target sources', async () => {
        const context = setup();

        await context.dispatch([
            { eventSourceId: 'ledger', event: new ReturnedEvent(), eventStreamId: 'ledger-stream' },
            new ReturnedEvent(),
            { eventSourceId: 'ledger', event: new ReturnedEvent(), eventStreamId: 'other-ledger-stream' }
        ]);

        expect(context.appendManyOnce).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            EventSequenceId: 'event-log',
            Events: ['ledger-stream', 'order-stream', 'other-ledger-stream'].map((streamId, index) => ({
                IdempotencyKey: context.expectedKey(index),
                Event: expect.objectContaining({ EventSourceId: index === 1 ? 'trigger' : 'ledger', EventStreamId: streamId })
            }))
        }));
        expect(context.appendManyForEventSources).not.toHaveBeenCalled();
    });

    it('should append without keys and warn once per reactor when the kernel lacks idempotent appends', async () => {
        const context = setup(false);

        await context.dispatch(new ReturnedEvent());
        await context.dispatch({ eventSourceId: 'ledger', event: new ReturnedEvent() });

        expect(context.appendManyForEventSources).toHaveBeenCalledTimes(2);
        expect(context.appendOnce).not.toHaveBeenCalled();
        expect(context.appendManyOnce).not.toHaveBeenCalled();
        expect(context.logger.warn).toHaveBeenCalledTimes(1);
    });
});
