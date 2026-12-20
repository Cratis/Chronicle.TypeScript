// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

const types = (...ids: string[]) => ids.map(id => new EventTypeId(id));

async function aKernelForwarding(...ids: string[]) {
    const kernel = new a_kernel_replacing_subscriptions_by_id();
    await kernel.subscriptions.subscribe('other', 'other', builder => ids.forEach(id => builder.withEventType(new EventTypeId(id))));
    return kernel;
}

describe('when a runtime registration fails after its subscription was acknowledged', () => {
    it('should withdraw only the event types it added, keeping those that existed before and those another registration needs', async () => {
        const kernel = await aKernelForwarding('existing');
        const implicit = new ImplicitSubscriptions(kernel.subscriptions);
        let reject!: (error: Error) => void;
        const failing = implicit.registerWith('runtime:failing', [{ sourceEventStore: 'other', eventTypes: types('existing', 'abandoned', 'shared') }],
            () => new Promise<void>((_, rejectRegistration) => reject = rejectRegistration));
        await implicit.registerWith('runtime:succeeding', [{ sourceEventStore: 'other', eventTypes: types('shared') }], async () => undefined);

        reject(new Error('rejected'));

        await expect(failing).rejects.toThrow('rejected');
        expect(kernel.eventTypesOf('other')).toEqual(['existing', 'shared']);
    });

    it('should surface the registration error and leave the subscription when the subscriptions cannot be read again', async () => {
        const kernel = await aKernelForwarding('existing');
        const implicit = new ImplicitSubscriptions(kernel.subscriptions);
        const getAll = kernel.subscriptions.getAll;
        kernel.subscriptions.getAll = vi.fn().mockImplementationOnce(getAll).mockRejectedValue(new Error('unavailable'));

        const registering = implicit.registerWith('runtime:failing', [{ sourceEventStore: 'other', eventTypes: types('abandoned') }],
            () => Promise.reject(new Error('rejected')));

        await expect(registering).rejects.toThrow('rejected');
        expect(kernel.eventTypesOf('other')).toEqual(['abandoned', 'existing']);
    });
});
