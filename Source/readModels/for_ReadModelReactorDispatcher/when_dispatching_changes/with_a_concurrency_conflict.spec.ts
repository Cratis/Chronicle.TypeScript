// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { expect, it } from 'vitest';
import { EventSequenceNumber } from '../../../eventSequences/EventSequenceNumber.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { ReadModelReactorDispatcher } from '../../ReadModelReactorDispatcher.js';
import { readModelReactor } from '../../readModelReactor.js';
import { Model, change, store } from '../../for_ReadModelReactors/given/reactorFixture.fixture.js';

@eventType('read-model-reactor-concurrency-effect')
class Effect {}

@readModelReactor(Model, 'concurrency-conflict')
class Reactor { modified() { return { eventSourceId: 'source', event: new Effect() }; } }

it('should reject dispatch when the side-effect append has a concurrency conflict', async () => {
    const fixture = store();
    const appendResult = {
        sequenceNumber: EventSequenceNumber.unset,
        isSuccess: false,
        constraintViolations: [],
        errors: [],
        concurrencyViolation: {
            eventSourceId: 'source',
            expectedSequenceNumber: new EventSequenceNumber(2n),
            actualSequenceNumber: new EventSequenceNumber(3n)
        }
    };
    fixture.appendMany.mockResolvedValue([appendResult]);
    const dispatcher = new ReadModelReactorDispatcher(Reactor, fixture.value, () => fixture.eventLog);

    await expect(dispatcher.dispatch(change(), new AbortController().signal)).rejects.toThrow(/concurrency/i);
});
