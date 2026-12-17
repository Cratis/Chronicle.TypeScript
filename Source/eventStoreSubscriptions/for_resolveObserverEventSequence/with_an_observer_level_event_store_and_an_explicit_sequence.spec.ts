// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, EventStoreCannotBeCombinedWithExplicitEventSequence } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventStore('other')
class Observer {}

describe('when declaring an event store and an explicit sequence on the observer', () => {
    let resolve: () => string;
    beforeEach(() => {
        resolve = () => resolveObserverEventSequence(Observer, 'explicit', [], [], 'store');
    });

    it('should reject the conflicting routing declarations', () => {
        resolve.should.throw(EventStoreCannotBeCombinedWithExplicitEventSequence);
    });
});
