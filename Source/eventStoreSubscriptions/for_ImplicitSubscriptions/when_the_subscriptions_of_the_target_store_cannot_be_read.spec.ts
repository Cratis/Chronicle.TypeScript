// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { status } from '@grpc/grpc-js';
import { describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/EventTypeId.js';
import type { ChronicleLogEntry } from '../../logging/ChronicleLogEntry.js';
import { ChronicleLogLevel } from '../../logging/ChronicleLogLevel.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

function aClientThatCannotRead(error: unknown) {
    const kernel = new a_kernel_replacing_subscriptions_by_id();
    const entries: ChronicleLogEntry[] = [];
    kernel.subscriptions.getAll = vi.fn().mockRejectedValue(error);
    const implicit = new ImplicitSubscriptions(kernel.subscriptions, { log: entry => entries.push(entry) });
    const pass = () => implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known')] }]);
    return { kernel, entries, pass };
}

describe('when the subscriptions of the target store cannot be read', () => {
    it.each([status.PERMISSION_DENIED, status.UNAUTHENTICATED])('should subscribe with what this client needs and warn once (code %s)', async code => {
        const { kernel, entries, pass } = aClientThatCannotRead(Object.assign(new Error('denied'), { code }));

        await pass();
        await pass();

        expect(kernel.eventTypesOf('other')).toEqual(['known']);
        const warnings = entries.filter(entry => entry.level === ChronicleLogLevel.Warn);
        expect(warnings).toHaveLength(1);
        expect(warnings[0].attributes).toEqual({ sourceEventStore: 'other' });
    });

    it('should fail on any other error without subscribing', async () => {
        const { kernel, pass } = aClientThatCannotRead(Object.assign(new Error('unavailable'), { code: status.UNAVAILABLE }));

        await expect(pass()).rejects.toThrow('unavailable');
        expect(kernel.definitions.size).toBe(0);
    });
});
