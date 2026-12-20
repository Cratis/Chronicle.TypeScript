// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

describe('when clients with different event types subscribe a target store to the same source', () => {
    it('should keep forwarding the event types of both, whichever registers last', async () => {
        const kernel = new a_kernel_replacing_subscriptions_by_id();
        // A newer replica knows an event type the older one, still running in a rolling deploy, does not.
        const newer = new ImplicitSubscriptions(kernel.subscriptions);
        const older = new ImplicitSubscriptions(kernel.subscriptions);

        await newer.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known'), new EventTypeId('added')] }]);
        await older.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known')] }]);

        expect(kernel.eventTypesOf('other')).toEqual(['added', 'known']);
        expect(kernel.definitions.size).toBe(1);
    });
});
