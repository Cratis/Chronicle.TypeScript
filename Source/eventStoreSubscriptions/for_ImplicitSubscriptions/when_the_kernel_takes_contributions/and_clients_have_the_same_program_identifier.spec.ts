// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, expect, it } from 'vitest';
import { EventTypeId } from '../../../events/index.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const from = (...ids: string[]) => [{ sourceEventStore: 'other', eventTypes: ids.map(id => new EventTypeId(id)) }];

describe('when the kernel takes contributions and clients have the same program identifier', () => {
    let kernel: a_kernel_taking_contributions;

    beforeEach(() => { kernel = new a_kernel_taking_contributions(); });

    it.each(['orders', 'Unknown'])('should keep what a newer replica of %s needs when an older one registers after it', async program => {
        await kernel.aClient(program).replace('pass:Default', from('placed', 'added-by-the-newer'));

        await kernel.aClient(program).replace('pass:Default', from('placed'));

        expect(kernel.eventTypesOf('other')).toEqual(['added-by-the-newer', 'placed']);
    });

    it('should share one contribution between replicas needing the same, in any order', async () => {
        await kernel.aClient('orders').replace('pass:Default', from('placed', 'shipped'));
        await kernel.aClient('orders').replace('pass:Default', from('shipped', 'placed'));

        expect(kernel.contributionsOf('other')).toEqual([['placed', 'shipped']]);
    });

    // The kernel keeps owners, so releases of this client must agree on them; another name adds a contribution for good.
    it('should name the same owner in every release', async () => {
        await kernel.aClient('orders').replace('pass:Default', from('placed'));

        expect(kernel.ownersOf('other')).toEqual(['orders/0f00ba5b67669cea1e722908d009ebab']);
    });
});
