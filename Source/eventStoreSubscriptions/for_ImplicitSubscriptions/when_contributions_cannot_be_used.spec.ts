// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStoreSubscriptionContributionRefusal as Refusal } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptionIsConstrained } from '../index.js';
import { a_kernel_taking_contributions } from './given/a_kernel_taking_contributions.js';

const planned = [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('placed')] }];
type Kernel = a_kernel_taking_contributions;

describe('when contributions cannot be used', () => {
    let kernel: Kernel;

    beforeEach(() => { kernel = new a_kernel_taking_contributions(); });

    const cases: { reason: string; program: string; arrange: (kernel: Kernel) => void; attempts: number }[] = [
        { reason: 'the kernel does not advertise them', program: 'orders', arrange: kernel => { kernel.capabilities = []; }, attempts: 0 },
        { reason: 'the program identifier is the default', program: 'Unknown', arrange: () => undefined, attempts: 0 },
        { reason: 'the program identifier is blank', program: ' ', arrange: () => undefined, attempts: 0 },
        { reason: 'the kernel answers that they are not available yet', program: 'orders', arrange: kernel => { kernel.refusals.push(Refusal.NotYetAvailable); }, attempts: 1 },
        {
            reason: 'the kernel does not serve them', program: 'orders', attempts: 1,
            arrange: kernel => { kernel.contribute.mockRejectedValueOnce(new ClientError('/Contribute', Status.UNIMPLEMENTED, 'not served')); }
        }
    ];

    it.each(cases)('should widen the subscription directly when $reason', async ({ program, arrange, attempts }) => {
        kernel.subscriptions.set('other', { source: 'other', tags: [], direct: ['existing'], contributions: new Map() });
        arrange(kernel);

        await kernel.aClient(program).replace('pass:Default', planned);

        expect(kernel.subscriptions.get('other')?.direct).toEqual(['existing', 'placed']);
        expect(kernel.contribute).toHaveBeenCalledTimes(attempts);
    });

    it('should not overwrite a constrained subscription', async () => {
        kernel.subscriptions.set('other', { source: 'other', tags: [{ Name: 'audience', Value: 'theirs' }], direct: ['existing'], contributions: new Map() });
        kernel.refusals.push(Refusal.NotYetAvailable);

        await expect(kernel.aClient('orders').replace('pass:Default', planned)).rejects.toBeInstanceOf(ImplicitSubscriptionIsConstrained);

        expect(kernel.add).not.toHaveBeenCalled();
    });
});
