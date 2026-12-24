// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, expect, it } from 'vitest';
import { EventTypeId } from '../../../events/index.js';
import { ChronicleLogLevel } from '../../../logging/ChronicleLogLevel.js';
import { ImplicitSubscriptionIsConstrained } from '../../index.js';
import type { ImplicitSubscriptions } from '../../ImplicitSubscriptions.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const needing = (sourceEventStore: string, ...ids: string[]) => ({ sourceEventStore, eventTypes: ids.map(id => new EventTypeId(id)) });
const from = (...ids: string[]) => [needing('other', ...ids)];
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
    });

    it('should withdraw only what that registration contributed', async () => {
        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected)).rejects.toBe(rejection);

        expect(kernel.contributionsOf('other')).toEqual([['planned']]);
        expect(kernel.logger.log).not.toHaveBeenCalled();
    });

    it.each([
        { whose: 'another client with the same program identifier', other: () => kernel.aClient('orders') },
        { whose: 'the same client', other: () => client }
    ])('should keep an identical registration of $whose', async ({ other }) => {
        await other().registerWith('runtime:Default/late', from('late'), accepted);

        await expect(client.registerWith('runtime:Default/late', from('late'), rejected)).rejects.toBe(rejection);

        expect(kernel.contributionsOf('other')).toEqual([['late'], ['planned']]);
    });

    it('should not contribute its event types again on later passes', async () => {
        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected)).rejects.toBe(rejection);

        await client.replace('pass:Default', from('planned'));

        expect(kernel.eventTypesOf('other')).toEqual(['planned']);
    });

    it('should withdraw a contribution whose answer was lost', async () => {
        const lost = new Error('connection lost');
        const contribute = kernel.contribute.getMockImplementation()!;
        kernel.contribute.mockImplementationOnce(async request => { await contribute(request); throw lost; });

        await expect(client.registerWith('runtime:Default/late', from('abandoned'), accepted)).rejects.toBe(lost);

        expect(kernel.contributionsOf('other')).toEqual([['planned']]);
    });

    it('should withdraw what other sources recorded when one is refused', async () => {
        kernel.subscriptions.set('second', { source: 'second', tags: [{ Name: 'audience', Value: 'theirs' }], direct: ['existing'], contributions: new Map() });

        await expect(client.registerWith('runtime:Default/late', [...from('abandoned'), needing('second', 'abandoned')], accepted))
            .rejects.toBeInstanceOf(ImplicitSubscriptionIsConstrained);

        expect(kernel.contributionsOf('other')).toEqual([['planned']]);
    });

    it('should report why registration failed, and log it, when withdrawing fails too', async () => {
        kernel.withdraw.mockRejectedValueOnce(new Error('unavailable'));

        await expect(client.registerWith('runtime:Default/late', from('abandoned'), rejected)).rejects.toBe(rejection);

        expect(kernel.logger.log).toHaveBeenCalledWith(expect.objectContaining({
            level: ChronicleLogLevel.Warn, attributes: expect.objectContaining({ targetEventStore: 'target', sourceEventStore: 'other' })
        }));
    });
});
