// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { eventStore, eventType } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('first-event')
@eventStore('first')
class FirstEvent {}

@eventType('second-event')
@eventStore('second')
class SecondEvent {}

@eventStore('other')
class Observer {}

describe('when declaring an event store on the observer', () => {
    it.each([
        ['store', 'inbox-other'],
        ['other', 'event-log']
    ])('should route an observer in %s to %s', (currentStore, expected) => {
        const sequence = resolveObserverEventSequence(Observer, undefined, ['first-event', 'second-event'], [FirstEvent, SecondEvent], currentStore);
        sequence.should.equal(expected);
    });
});
