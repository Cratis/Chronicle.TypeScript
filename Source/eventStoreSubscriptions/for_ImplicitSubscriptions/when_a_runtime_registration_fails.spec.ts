// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

const types = (...ids: string[]) => ids.map(id => new EventTypeId(id));
const rejected = () => Promise.reject(new Error('rejected'));

async function aClient() {
    const kernel = new a_kernel_replacing_subscriptions_by_id();
    await kernel.subscriptions.subscribe('other', 'other', builder => builder.withEventType(new EventTypeId('existing')));
    const subscribe = vi.spyOn(kernel.subscriptions, 'subscribe');
    const unsubscribe = vi.spyOn(kernel.subscriptions, 'unsubscribe');
    return { kernel, subscribe, unsubscribe, implicit: new ImplicitSubscriptions(kernel.subscriptions) };
}

describe('when a runtime registration fails after its subscription was acknowledged', () => {
    it('should leave the subscription on the kernel as it was acknowledged', async () => {
        const { kernel, subscribe, unsubscribe, implicit } = await aClient();

        await expect(implicit.registerWith('runtime:failing', [{ sourceEventStore: 'other', eventTypes: types('abandoned') }], rejected)).rejects.toThrow('rejected');

        expect(subscribe).toHaveBeenCalledTimes(1);
        expect(unsubscribe).not.toHaveBeenCalled();
        expect(kernel.eventTypesOf('other')).toEqual(['abandoned', 'existing']);
    });

    it('should not forward its event types on later sends', async () => {
        const { kernel, implicit } = await aClient();
        await expect(implicit.registerWith('runtime:failing', [{ sourceEventStore: 'other', eventTypes: types('abandoned') }], rejected)).rejects.toThrow('rejected');
        // Once the kernel no longer has them, as after it was reset, nothing this client sends restores them.
        kernel.definitions.clear();

        await implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: types('planned') }]);

        expect(kernel.eventTypesOf('other')).toEqual(['planned']);
    });

    it('should keep forwarding what another registration sent in the same write still needs', async () => {
        const { kernel, implicit } = await aClient();
        let reject!: (error: Error) => void;
        const failing = implicit.registerWith('runtime:failing', [{ sourceEventStore: 'other', eventTypes: types('abandoned', 'shared') }],
            () => new Promise<void>((_, rejectRegistration) => reject = rejectRegistration));
        const succeeding = implicit.registerWith('runtime:succeeding', [{ sourceEventStore: 'other', eventTypes: types('shared') }], async () => undefined);
        await succeeding;
        reject(new Error('rejected'));
        await expect(failing).rejects.toThrow('rejected');
        kernel.definitions.clear();

        await implicit.registerWith('runtime:later', [{ sourceEventStore: 'other', eventTypes: types('later') }], async () => undefined);

        expect(kernel.eventTypesOf('other')).toEqual(['later', 'shared']);
    });
});
