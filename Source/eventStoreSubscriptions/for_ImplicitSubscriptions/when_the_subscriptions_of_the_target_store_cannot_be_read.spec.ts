// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { status } from '@grpc/grpc-js';
import { describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/EventTypeId.js';
import { ImplicitSubscriptionCannotBeVerified } from '../ImplicitSubscriptionCannotBeVerified.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

function aClientThatCannotRead(error: unknown) {
    const kernel = new a_kernel_replacing_subscriptions_by_id();
    kernel.subscriptions.getAll = vi.fn().mockRejectedValue(error);
    const implicit = new ImplicitSubscriptions(kernel.subscriptions);
    const pass = () => implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known')] }]);
    return { kernel, pass };
}

describe('when the subscriptions of the target store cannot be read', () => {
    it.each([status.PERMISSION_DENIED, status.UNAUTHENTICATED])('should refuse without subscribing, since what other clients need cannot be kept (code %s)', async code => {
        const { kernel, pass } = aClientThatCannotRead(Object.assign(new Error('denied'), { code }));

        await expect(pass()).rejects.toMatchObject({ constructor: ImplicitSubscriptionCannotBeVerified, sourceEventStore: 'other' });
        expect(kernel.definitions.size).toBe(0);
    });

    it('should fail on any other error without subscribing', async () => {
        const { kernel, pass } = aClientThatCannotRead(Object.assign(new Error('unavailable'), { code: status.UNAVAILABLE }));

        await expect(pass()).rejects.toThrow('unavailable');
        expect(kernel.definitions.size).toBe(0);
    });
});
