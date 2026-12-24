// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, expect, it } from 'vitest';
import { EventTypeId } from '../../../events/index.js';
import { ChronicleLogLevel } from '../../../logging/ChronicleLogLevel.js';
import type { ImplicitSubscriptions } from '../../ImplicitSubscriptions.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const from = (...ids: string[]) => [{ sourceEventStore: 'other', eventTypes: ids.map(id => new EventTypeId(id)) }];
const rejection = new Error('rejected');
const rejected = () => Promise.reject(rejection);
const accepted = async () => undefined;

describe('when the kernel takes contributions and a runtime registration fails', () => {
    let kernel: a_kernel_taking_contributions;
    let client: ImplicitSubscriptions;

    beforeEach(async () => {
        kernel = new a_kernel_taking_contributions();
        client = kernel.aClient('orders');
        await client.replace('pass:Default', from('planned'));
        await kernel.aClient('shipping').registerWith('runtime:Default/late', from('shipped'), accepted, 'late');
    });

    it('should withdraw only what that registration contributed', async () => {
        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected, 'late')).rejects.toBe(rejection);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['planned'], 'shipping/projection/late': ['shipped'] });
    });

    it('should restore what an earlier registration of the same projection contributed', async () => {
        await client.registerWith('runtime:Default/late', from('earlier'), accepted, 'late');

        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected, 'late')).rejects.toBe(rejection);

        expect(kernel.contributionsOf('other')['orders/projection/late']).toEqual(['earlier']);
        expect(kernel.withdraw).not.toHaveBeenCalled();
    });

    it('should keep what the same projection needs in another namespace', async () => {
        await client.registerWith('runtime:tenant-a/late', from('first'), accepted, 'late');

        await expect(client.registerWith('runtime:tenant-b/late', from('second'), rejected, 'late')).rejects.toBe(rejection);

        expect(kernel.contributionsOf('other')['orders/projection/late']).toEqual(['first']);
    });

    it('should withdraw a contribution whose answer was lost', async () => {
        const lost = new Error('connection lost');
        const contribute = kernel.contribute.getMockImplementation()!;
        kernel.contribute.mockImplementationOnce(async request => { await contribute(request); throw lost; });

        await expect(client.registerWith('runtime:Default/late', from('abandoned'), accepted, 'late')).rejects.toBe(lost);

        expect(kernel.contributionsOf('other')).not.toHaveProperty('orders/projection/late');
    });

    it('should report why registration failed, and log it, when withdrawing fails too', async () => {
        kernel.withdraw.mockRejectedValueOnce(new Error('unavailable'));

        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected, 'late')).rejects.toBe(rejection);

        expect(kernel.logger.log).toHaveBeenCalledWith(expect.objectContaining({
            level: ChronicleLogLevel.Warn, attributes: expect.objectContaining({ sourceEventStore: 'other', projectionId: 'late' })
        }));
    });
});
