// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { Guid } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { EventSourceDefinition } from '../../eventSources/EventSourceDefinition.js';
import { eventSource, eventStream } from '../../eventSources/eventSource.js';
import type { IEventSources } from '../../eventSources/IEventSources.js';
import { ConcurrencyScopeBuilder } from '../../eventSequences/ConcurrencyScopeBuilder.js';
import { ConcurrencyScopeStreamDoesNotMatchAppend } from '../../eventSequences/ConcurrencyScopeStreamDoesNotMatchAppend.js';
import { EventSequenceId } from '../../eventSequences/index.js';
import type { IEventStore } from '../../IEventStore.js';
import { UnitOfWork } from '../UnitOfWork.js';

chai.should();

@eventSource({ name: 'UowOrder' })
@eventStream('Items')
@eventStream('Payment')
class UowOrder {}

const definition: EventSourceDefinition = {
    type: UowOrder as never, name: 'UowOrder', description: '', concurrency: 0,
    streams: [{ name: 'Items' }, { name: 'Payment' }] as never
};

describe('when committing a builder scope for another stream of the event source', () => {
    let appendMany: ReturnType<typeof vi.fn>;
    let error: unknown;
    beforeEach(async () => {
        appendMany = vi.fn().mockResolvedValue([{ isSuccess: true, constraintViolations: [], errors: [] }]);
        const store = {
            getEventSequence: () => ({ appendMany }),
            eventSources: { getFor: () => definition } as unknown as IEventSources
        } as unknown as IEventStore;
        const unitOfWork = new UnitOfWork(Guid.create(), () => {}, store);
        unitOfWork.addEvent(EventSequenceId.eventLog, 'order-0', {}, { eventSource: UowOrder as never, eventStream: 'Items' });
        unitOfWork.addEvent(new EventSequenceId('outbox'), 'order-1', {}, {
            eventSource: UowOrder as never,
            eventStream: 'Payment',
            concurrencyScope: new ConcurrencyScopeBuilder().forEventSource(UowOrder, 'Items').build()
        });
        // An equal scope without the definition link must not replace the linked one.
        unitOfWork.addEvent(new EventSequenceId('outbox'), 'order-1', {}, {
            eventSource: UowOrder as never,
            eventStream: 'Payment',
            concurrencyScope: new ConcurrencyScopeBuilder().withEventSourceType('UowOrder').withEventStreamType('Items').build()
        });
        error = await unitOfWork.commit().catch(caught => caught);
    });

    it('should refuse the commit', () => error.should.be.instanceOf(ConcurrencyScopeStreamDoesNotMatchAppend));
    it('should not write any group', () => appendMany.should.not.have.been.called);
});
