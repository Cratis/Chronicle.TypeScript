// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('local-event')
@eventStore('store')
class LocalEvent {}

class Observer {}

describe('when handling events from the current store', () => {
    let sequence: string;
    beforeEach(() => {
        sequence = resolveObserverEventSequence(Observer, undefined, ['local-event'], [LocalEvent], 'store');
    });

    it('should resolve to event-log', () => {
        sequence.should.equal('event-log');
    });
});
