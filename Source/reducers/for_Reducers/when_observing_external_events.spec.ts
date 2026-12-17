// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { eventStore, eventType, handles } from '../../events/index.js';
import { reducer } from '../reducer.js';
import { observeReducerMessages } from './given/observe_reducer_messages.js';

@eventType('external-item-counted')
@eventStore('producer')
class ItemCounted {}

class State { count = 0; }

@reducer('external-counts', undefined, State)
class Counts {
    @handles(ItemCounted)
    itemCounted() { return { count: 1 }; }
}

describe('when a reducer observes an event from an external store', () => {
    it('should register its observation on the inbox sequence', async () => {
        const { registration } = await observeReducerMessages(Counts, [ItemCounted], []);

        expect(registration.Reducer?.EventSequenceId).toBe('inbox-producer');
    });
});
