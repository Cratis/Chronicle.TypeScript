// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStoreSubscriptionContributionRefusal as Refusal } from '@cratis/chronicle.contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../../events/index.js';
import { ChronicleLogLevel } from '../../../logging/ChronicleLogLevel.js';
import type { ImplicitSubscriptions } from '../../ImplicitSubscriptions.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const late = [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('late')] }];
const warning = expect.objectContaining({
    level: ChronicleLogLevel.Warn, attributes: expect.objectContaining({ targetEventStore: 'target', sourceEventStore: 'other' })
});
type Kernel = a_kernel_taking_contributions;

describe('when the kernel takes contributions and a runtime registration succeeds', () => {
    let kernel: Kernel;
    let client: ImplicitSubscriptions;

    /** The owner the same event types have when a registration pass contributes them, which is there to stay. */
    const stableOwner = async () => {
        const another = new a_kernel_taking_contributions();
        await another.aClient('orders').replace('pass:Default', late);
        return another.ownersOf('other')[0];
    };

    beforeEach(() => {
        kernel = new a_kernel_taking_contributions();
        client = kernel.aClient('orders');
    });

    it('should forward the event types before registering, and leave only the contribution that stays', async () => {
        const register = vi.fn(async () => { expect(kernel.eventTypesOf('other')).toEqual(['late']); });

        await client.registerWith('runtime:Default/late', late, register);

        expect(register).toHaveBeenCalledTimes(1);
        expect(kernel.ownersOf('other')).toEqual([await stableOwner()]);
        expect(kernel.logger.log).not.toHaveBeenCalled();
    });

    it.each<{ reason: string; arrange: (kernel: Kernel) => void }>([
        { reason: 'is refused', arrange: kernel => { kernel.refusals.push(Refusal.Contended, Refusal.Contended); } },
        { reason: 'is not available any more', arrange: kernel => { kernel.refusals.push(Refusal.NotYetAvailable); } },
        { reason: 'gets no answer', arrange: kernel => { kernel.contribute.mockRejectedValueOnce(new Error('connection lost')); } }
    ])('should keep the temporary contribution, until the next pass, when the one that stays $reason', async ({ arrange }) => {
        await client.registerWith('runtime:Default/late', late, async () => arrange(kernel));

        expect(kernel.contributionsOf('other')).toEqual([['late']]);
        expect(kernel.withdraw).not.toHaveBeenCalled();
        expect(kernel.logger.log).toHaveBeenCalledWith(warning);

        await client.replace('pass:Default', []);
        expect(kernel.ownersOf('other')).toContain(await stableOwner());
    });

    it('should log it, and still succeed, when the temporary contribution cannot be withdrawn', async () => {
        kernel.withdraw.mockRejectedValueOnce(new Error('unavailable'));

        await client.registerWith('runtime:Default/late', late, async () => undefined);

        expect(kernel.ownersOf('other')).toContain(await stableOwner());
        expect(kernel.logger.log).toHaveBeenCalledWith(warning);
    });
});
