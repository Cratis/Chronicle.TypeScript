// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType } from '../../index.js';
import { resolveObserverEventSequence } from '../resolveObserverEventSequence.js';

chai.should();

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

@eventType('undeclared-event')
class UndeclaredEvent {}

class Observer {}

describe('when handling events from one external store and events with no declared store', () => {
    let sequence: string;
    beforeEach(() => {
        sequence = resolveObserverEventSequence(Observer, undefined, ['external-event', 'undeclared-event'], [ExternalEvent, UndeclaredEvent], 'store');
    });

    it('should resolve to inbox-other', () => {
        sequence.should.equal('inbox-other');
    });
});
