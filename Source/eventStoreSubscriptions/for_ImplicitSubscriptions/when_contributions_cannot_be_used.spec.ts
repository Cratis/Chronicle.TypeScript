// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStoreSubscriptionContributionRefusal as Refusal } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptionIsConstrained } from '../index.js';
import type { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_taking_contributions } from './given/a_kernel_taking_contributions.js';

const planned = [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('placed')] }];
type Kernel = a_kernel_taking_contributions;

describe('when contributions cannot be used', () => {
    let kernel: Kernel;

    beforeEach(() => { kernel = new a_kernel_taking_contributions(); });

    const cases: { reason: string; arrange: (kernel: Kernel) => void; attempts: number }[] = [
        { reason: 'the kernel does not advertise them', arrange: kernel => { kernel.capabilities = []; }, attempts: 0 },
        { reason: 'the connection has no client for them', arrange: kernel => { kernel.servesContributions = false; }, attempts: 0 },
        { reason: 'the kernel answers that they are not available yet', arrange: kernel => { kernel.refusals.push(Refusal.NotYetAvailable); }, attempts: 1 },
        {
            reason: 'the kernel does not serve them', attempts: 1,
            arrange: kernel => { kernel.contribute.mockRejectedValueOnce(new ClientError('/Contribute', Status.UNIMPLEMENTED, 'not served')); }
        }
    ];
    const operations: { operation: string; run: (client: ImplicitSubscriptions) => Promise<void> }[] = [
        { operation: 'a registration pass', run: client => client.replace('pass:Default', planned) },
        { operation: 'a runtime registration', run: client => client.registerWith('runtime:Default/late', planned, async () => undefined) }
    ];

    it.each(cases.flatMap(entry => operations.map(operation => ({ ...entry, ...operation }))))('should widen the subscription directly for $operation when $reason', async ({ run, arrange, attempts }) => {
        kernel.subscriptions.set('other', { source: 'other', tags: [], direct: ['existing'], contributions: new Map() });
        arrange(kernel);

        await run(kernel.aClient('orders'));

        expect(kernel.subscriptions.get('other')?.direct).toEqual(['existing', 'placed']);
        expect(kernel.contribute).toHaveBeenCalledTimes(attempts);
        expect(kernel.withdraw).not.toHaveBeenCalled();
    });

    it('should not overwrite a constrained subscription', async () => {
        kernel.subscriptions.set('other', { source: 'other', tags: [{ Name: 'audience', Value: 'theirs' }], direct: ['existing'], contributions: new Map() });
        kernel.refusals.push(Refusal.NotYetAvailable);

        await expect(kernel.aClient('orders').replace('pass:Default', planned)).rejects.toBeInstanceOf(ImplicitSubscriptionIsConstrained);

        expect(kernel.add).not.toHaveBeenCalled();
    });
});
