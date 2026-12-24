// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStoreSubscriptionContributionRefusal as Refusal } from '@cratis/chronicle.contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChronicleCallFailed } from '../../../connection/callResults.js';
import { EventTypeId } from '../../../events/index.js';
import { ImplicitSubscriptionIdentifierInUse, ImplicitSubscriptionIsConstrained, ImplicitSubscriptionRefused } from '../../index.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const planned = [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('placed')] }];

describe('when the kernel takes contributions but refuses one', () => {
    let kernel: a_kernel_taking_contributions;

    beforeEach(() => { kernel = new a_kernel_taking_contributions(); });

    it.each([
        { reason: 'has a filter this application has not', source: 'other', tags: [{ Name: 'audience', Value: 'theirs' }], audiences: undefined, error: ImplicitSubscriptionIsConstrained },
        { reason: 'lacks the configured filter', source: 'other', tags: [], audiences: { other: ['ours'] }, error: ImplicitSubscriptionRefused },
        { reason: 'reads another store', source: 'another', tags: [], audiences: undefined, error: ImplicitSubscriptionIdentifierInUse }
    ])('should write nothing when the existing subscription $reason', async ({ source, tags, audiences, error }) => {
        const existing = { source, tags, direct: ['existing'], contributions: new Map() };
        kernel.subscriptions.set('other', existing);

        await expect(kernel.aClient('orders', { audiences }).replace('pass:Default', planned)).rejects.toBeInstanceOf(error);

        expect(kernel.subscriptions.get('other')).toEqual({ source, tags, direct: ['existing'], contributions: new Map() });
        expect(kernel.add).not.toHaveBeenCalled();
    });

    it('should retry once when other writers got in between', async () => {
        kernel.refusals.push(Refusal.Contended);

        await kernel.aClient('orders').replace('pass:Default', planned);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['placed'] });
    });

    it.each([
        { refusals: [Refusal.Contended, Refusal.Contended], refusal: 'contended', attempts: 2 },
        { refusals: [Refusal.InvalidOwner], refusal: 'invalidOwner', attempts: 1 },
        { refusals: [Refusal.KernelOwnedEventStore], refusal: 'kernelOwnedEventStore', attempts: 1 },
        { refusals: [99 as Refusal], refusal: 'unknown', attempts: 1 }
    ])('should fail with $refusal after $attempts attempt(s), without subscribing directly', async ({ refusals, refusal, attempts }) => {
        kernel.refusals.push(...refusals);

        await expect(kernel.aClient('orders').replace('pass:Default', planned)).rejects.toMatchObject({ name: 'ImplicitSubscriptionRefused', refusal });

        expect(kernel.contribute).toHaveBeenCalledTimes(attempts);
        expect(kernel.add).not.toHaveBeenCalled();
    });

    it('should fail when the command is not authorized', async () => {
        kernel.contribute.mockResolvedValueOnce({ IsAuthorized: false, ValidationResults: [], ExceptionMessages: [], Response: undefined } as never);

        await expect(kernel.aClient('orders').replace('pass:Default', planned)).rejects.toBeInstanceOf(ChronicleCallFailed);

        expect(kernel.add).not.toHaveBeenCalled();
    });
});
