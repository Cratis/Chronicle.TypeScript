// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/EventTypeId.js';
import { EventStoreSubscriptionDefinition } from '../EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from '../EventStoreSubscriptionId.js';
import type { IEventStoreSubscriptionBuilder } from '../IEventStoreSubscriptionBuilder.js';
import type { IEventStoreSubscriptions } from '../IEventStoreSubscriptions.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

const needsThird = [{ sourceEventStore: 'third', eventTypes: [new EventTypeId('third-event')] }];
const rejected = () => Promise.reject(new Error('rejected'));

describe('when a rejected runtime registration was the only reader of a source store', () => {
    let kernel: Map<string, EventStoreSubscriptionDefinition>;
    let calls: string[];
    let subscriptions: { subscribe: ReturnType<typeof vi.fn>; unsubscribe: ReturnType<typeof vi.fn>; getAll: ReturnType<typeof vi.fn> };
    let implicit: ImplicitSubscriptions;

    beforeEach(() => {
        kernel = new Map();
        calls = [];
        subscriptions = {
            subscribe: vi.fn(async (id: string, source: string, configure?: (builder: IEventStoreSubscriptionBuilder) => void) => {
                configure?.({ withEventType: () => undefined } as unknown as IEventStoreSubscriptionBuilder);
                calls.push(`subscribe ${id}`);
                kernel.set(id, new EventStoreSubscriptionDefinition(new EventStoreSubscriptionId(id), source, []));
            }),
            unsubscribe: vi.fn(async (id: string) => {
                calls.push(`unsubscribe ${id}`);
                kernel.delete(id);
            }),
            getAll: vi.fn(async () => [...kernel.values()])
        };
        implicit = new ImplicitSubscriptions(subscriptions as unknown as IEventStoreSubscriptions, { intervalMs: 100, timeoutMs: 10_000 });
    });

    afterEach(() => vi.useRealTimers());

    it('should hold a later send until the kernel no longer lists the removed subscription', async () => {
        vi.useFakeTimers();
        // The kernel acknowledges the removal but applies it later.
        subscriptions.unsubscribe.mockImplementationOnce(async (id: string) => { calls.push(`unsubscribe ${id}`); });
        const failing = implicit.registerWith('runtime:a', needsThird, rejected).catch(() => undefined);
        await vi.advanceTimersByTimeAsync(0);
        expect(calls).toEqual(['subscribe third', 'unsubscribe third']);

        const later = implicit.registerWith('runtime:b', needsThird, async () => undefined);
        await vi.advanceTimersByTimeAsync(250);
        // The kernel still lists it, so the later send waits rather than being erased when the removal is applied.
        expect(calls).toEqual(['subscribe third', 'unsubscribe third']);

        kernel.delete('third');
        await vi.advanceTimersByTimeAsync(100);
        await Promise.all([failing, later]);
        expect(calls).toEqual(['subscribe third', 'unsubscribe third', 'subscribe third']);
    });

    it('should put the store back once when overlapping registrations that both needed it are rejected', async () => {
        let rejectFirst!: (error: Error) => void;
        const first = implicit.registerWith('runtime:a', needsThird, () => new Promise((_resolve, reject) => { rejectFirst = reject; }));
        const second = implicit.registerWith('runtime:b', needsThird, async () => {
            rejectFirst(new Error('rejected'));
            await first.catch(() => undefined);
            throw new Error('rejected');
        });

        await Promise.allSettled([first, second]);
        expect(calls.filter(call => call.startsWith('unsubscribe'))).toEqual(['unsubscribe third']);
        expect(calls.at(-1)).toBe('unsubscribe third');
        expect(kernel.has('third')).toBe(false);
    });

    it('should leave the subscription as sent when the existing subscriptions cannot be read', async () => {
        subscriptions.getAll.mockRejectedValue(new Error('unavailable'));

        await expect(implicit.registerWith('runtime:a', needsThird, rejected)).rejects.toThrow('rejected');
        expect(calls).toEqual(['subscribe third']);
    });

    it('should register as usual when the existing subscriptions cannot be read', async () => {
        subscriptions.getAll.mockRejectedValue(new Error('unavailable'));
        const register = vi.fn(async () => undefined);

        await implicit.registerWith('runtime:a', needsThird, register);
        expect(register).toHaveBeenCalled();
        expect(calls).toEqual(['subscribe third']);
    });
});
