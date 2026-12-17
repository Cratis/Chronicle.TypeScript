// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventType } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('undeclared-event')
class UndeclaredEvent {}

class Observer {}

describe('when handling events with no declared store', () => {
    let sequence: string;
    beforeEach(() => {
        sequence = resolveObserverEventSequence(Observer, undefined, ['undeclared-event'], [UndeclaredEvent], 'store');
    });

    it('should resolve to event-log', () => {
        sequence.should.equal('event-log');
    });
});
