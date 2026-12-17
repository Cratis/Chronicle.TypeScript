// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, MultipleEventStoresDefined } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('first-event')
@eventStore('first')
class FirstEvent {}

@eventType('second-event')
@eventStore('second')
class SecondEvent {}

class Observer {}

describe('when handling events from multiple stores', () => {
    let resolve: () => string;
    beforeEach(() => {
        resolve = () => resolveObserverEventSequence(Observer, undefined, ['first-event', 'second-event'], [FirstEvent, SecondEvent], 'store');
    });

    it('should reject the conflicting routing declarations', () => {
        resolve.should.throw(MultipleEventStoresDefined);
    });
});
