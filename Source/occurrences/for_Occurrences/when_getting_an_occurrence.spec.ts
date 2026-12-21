// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceKind as ContractOccurrenceKind, OccurrenceState as ContractOccurrenceState } from '@cratis/chronicle.contracts';
import { chai, describe, it } from 'vitest';
import { OccurrenceKind } from '../OccurrenceKind.js';
import { OccurrencesNotSupported } from '../OccurrencesNotSupported.js';
import { OccurrenceState } from '../OccurrenceState.js';
import { TriggerNotValid } from '../TriggerNotValid.js';
import { a_kernel_occurrences_service, anOccurrence, recordedAt } from './given/a_kernel_occurrences_service.js';

const should = chai.should();

describe('when getting a quarantined occurrence', () => {
    it('should read its delivery state in the namespace', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.occurrence = anOccurrence({
            State: ContractOccurrenceState.Quarantined,
            Kind: ContractOccurrenceKind.Schedule,
            Attempts: 5,
            Epoch: 5n,
            LastError: 'payment service unavailable',
            Due: { Value: recordedAt },
            Owner: 'connection-1',
            RetriedBy: 'operator'
        });
        const snapshot = await kernel.occurrences.getOccurrence('occurrence-1');
        snapshot!.should.deep.equal({
            id: 'occurrence-1',
            trigger: 'order-placed',
            kind: OccurrenceKind.schedule,
            payload: { orderId: 'o-1' },
            schemaRevision: 1n,
            recordedAt: new Date(recordedAt),
            due: new Date(recordedAt),
            state: OccurrenceState.quarantined,
            attempts: 5,
            epoch: 5n,
            leaseExpiry: undefined,
            lastError: 'payment service unavailable',
            nextAttempt: undefined
        });
        kernel.calls.should.deep.equal([{
            operation: 'getOccurrence',
            request: { EventStore: 'store', Namespace: 'tenant-a', OccurrenceId: 'occurrence-1', ApplicationScope: false }
        }]);
    });
});

describe('when getting an occurrence that was never recorded', () => {
    it.each([
        ['no occurrence', undefined],
        ['an empty occurrence', anOccurrence({ Id: '' })]
    ])('should return nothing for %s', async (_, answer) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.occurrence = answer;
        should.not.exist(await kernel.occurrences.getOccurrence('occurrence-1'));
    });
});

describe('when the kernel answers with an occurrence the client cannot read', () => {
    it.each([
        ['another occurrence', anOccurrence({ Id: 'occurrence-2' })],
        ['a payload that is not JSON', anOccurrence({ Payload: '{not json' })],
        ['an unknown state', anOccurrence({ State: 99 as ContractOccurrenceState })],
        ['an unknown kind', anOccurrence({ Kind: 99 as ContractOccurrenceKind })],
        ['no recorded time', anOccurrence({ RecordedAt: undefined })],
        ['an empty recorded time', anOccurrence({ RecordedAt: { Value: '' } })],
        ['a recorded time that is not a timestamp', anOccurrence({ RecordedAt: { Value: 'yesterday' } })],
        ['an optional time that is not a timestamp', anOccurrence({ NextAttempt: { Value: 'soon' } })]
    ])('should refuse %s', async (_, answer) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.occurrence = answer;
        (await kernel.occurrences.getOccurrence('occurrence-1').catch(caught => caught)).should.be.instanceOf(TriggerNotValid);
    });
});

describe('when getting an occurrence from a kernel without occurrence support', () => {
    it('should refuse without calling the kernel', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = ['effect-receipts'];
        (await kernel.occurrences.getOccurrence('occurrence-1').catch(caught => caught)).should.be.instanceOf(OccurrencesNotSupported);
        kernel.calls.should.be.empty;
    });
});
