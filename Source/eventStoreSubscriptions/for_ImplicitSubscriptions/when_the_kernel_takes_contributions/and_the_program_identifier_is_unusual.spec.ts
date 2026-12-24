// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { EventTypeId } from '../../../events/index.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const from = (...ids: string[]) => [{ sourceEventStore: 'other', eventTypes: ids.map(id => new EventTypeId(id)) }];

describe('when the kernel takes contributions and the program identifier is unusual', () => {
    it.each([
        { identifier: 'the default', program: 'Unknown' },
        { identifier: 'empty', program: '' },
        { identifier: 'as long as is used unchanged', program: 'p'.repeat(200) },
        { identifier: 'one character longer than that', program: 'p'.repeat(201) },
        { identifier: 'longer than an owner may be', program: 'p'.repeat(5_000) }
    ])('should contribute the pass and a runtime registration when it is $identifier', async ({ program }) => {
        const kernel = new a_kernel_taking_contributions();
        const client = kernel.aClient(program);

        await client.replace('pass:Default', from('planned'));
        await client.registerWith('runtime:Default/late', from('late'), async () => undefined);

        expect(kernel.contributionsOf('other')).toEqual([['late'], ['planned']]);
        expect(kernel.add).not.toHaveBeenCalled();
    });
});
