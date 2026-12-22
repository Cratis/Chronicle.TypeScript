// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { Address, a_sequence, ExtendedAddress } from './given.fixture.js';

@eventType('subclass-legacy')
class OrderPlaced {
    @field(Address) address = new ExtendedAddress();
    @field(Array, { genericArguments: [Address] }) stops = [new ExtendedAddress()];
}

describe('when appending subclass members with legacy decorators', () => {
    it('should warn for the closed object schema but not for the open array items', async () => {
        const { sequence, log } = a_sequence();
        await sequence.append('order', new OrderPlaced());
        expect(log.mock.calls.map(([entry]) => entry.attributes.path)).toEqual(['address']);
    });
});
