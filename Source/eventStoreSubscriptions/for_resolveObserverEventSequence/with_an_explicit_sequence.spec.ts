// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

class Observer {}

describe('when declaring an explicit sequence with events from an external store', () => {
    let sequence: string;
    beforeEach(() => {
        sequence = resolveObserverEventSequence(Observer, 'explicit', ['external-event'], [ExternalEvent], 'store');
    });

    it('should resolve to explicit', () => {
        sequence.should.equal('explicit');
    });
});
