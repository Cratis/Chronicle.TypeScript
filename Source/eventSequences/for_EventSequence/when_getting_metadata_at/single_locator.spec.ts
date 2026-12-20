// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventMetadataResponse, IdentityResolution as WireResolution, InitiatorType as WireInitiator } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { Tag } from '../../../events/index.js';
import { EventSequenceNumber, IdentityResolution, InitiatorType, type EventMetadata } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when getting metadata for a single event', () => {
    let request: object;
    let result: EventMetadata | undefined;
    const occurred = new Date('2026-01-03T00:00:00.000Z');

    beforeEach(async () => {
        const { sequence, metadataAt } = createSequence();
        const row = EventMetadataResponse.fromJSON({
            SequenceNumber: '4', EventTypeId: 'ReadRecorded', EventSourceType: 'Orders', EventSourceId: 'source',
            EventStreamType: 'OrdersStream', EventStreamId: 'stream', Occurred: { Value: occurred.toISOString() },
            CorrelationId: { lo: '1', hi: '0' }, Tags: ['reviewed'], Subject: 'subject', EventSourceName: 'orders',
            Causation: [{ Type: 'command', Occurred: { Value: occurred.toISOString() }, Properties: { command: 'Review' } }],
            InitiatorType: WireInitiator.Agent,
            CausedBy: { Subject: 'agent', Name: 'Review agent', UserName: 'review-agent', Resolution: WireResolution.Resolved,
                OnBehalfOf: { Subject: 'reviewer', Name: '', UserName: '', Resolution: WireResolution.NameUnavailable } }
        });
        metadataAt.mockResolvedValue({ Data: [row] });
        result = await sequence.getMetadataAt(new EventSequenceNumber(4n));
        request = metadataAt.mock.calls[0][0];
    });

    it('should request metadata at the supplied locator', () => {
        request.should.deep.equal({ EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log', SequenceNumbers: [4n] });
    });

    it('should return metadata without payload and preserve the resolved identity chain', () => {
        result!.should.deep.equal({
            sequenceNumber: new EventSequenceNumber(4n), eventTypeId: 'ReadRecorded', eventSourceType: 'Orders', eventSourceId: 'source',
            eventStreamType: 'OrdersStream', eventStreamId: 'stream', occurred, correlationId: '00000001-0000-0000-0000-000000000000',
            causation: [{ type: 'command', occurred, properties: { command: 'Review' } }],
            causedBy: { subject: 'agent', name: 'Review agent', userName: 'review-agent', resolution: IdentityResolution.resolved,
                onBehalfOf: { subject: 'reviewer', name: '', userName: '', resolution: IdentityResolution.nameUnavailable } },
            initiatorType: InitiatorType.agent, tags: [new Tag('reviewed')], subject: 'subject', eventSourceName: 'orders'
        });
    });
});

it('should return no metadata when the single locator does not exist', async () => {
    const { sequence, metadataAt } = createSequence();
    metadataAt.mockResolvedValue({ Data: [] });
    chai.assert.isUndefined(await sequence.getMetadataAt(new EventSequenceNumber(4n)));
});
