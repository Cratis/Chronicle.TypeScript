// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceIngressStatus, OccurrenceKind } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { chai, describe, it } from 'vitest';
import { OccurrenceRecordStatus } from '../OccurrenceRecordStatus.js';
import { OccurrencesNotSupported } from '../OccurrencesNotSupported.js';
import { TriggerNotValid } from '../TriggerNotValid.js';
import { a_kernel_occurrences_service } from './given/a_kernel_occurrences_service.js';

chai.should();

describe('when recording an occurrence', () => {
    it.each([
        [OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_Recorded, OccurrenceRecordStatus.recorded],
        [OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_AlreadyRecorded, OccurrenceRecordStatus.alreadyRecorded],
        [OccurrenceIngressStatus.OccurrenceIdConflict, OccurrenceRecordStatus.occurrenceIdConflict],
        [OccurrenceIngressStatus.OccurrencePayloadInvalid, OccurrenceRecordStatus.occurrencePayloadInvalid]
    ])('should send the application trigger once in the namespace and return ingress status %s', async (answered, expected) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.ingressStatus = answered;
        const result = await kernel.occurrences.record('order-placed', { orderId: 'o-1' }, 'ingress-1');
        result.should.deep.equal({ id: 'occurrence-1', status: expected });
        kernel.calls.should.deep.equal([{
            operation: 'recordOccurrence',
            request: {
                EventStore: 'store',
                Namespace: 'tenant-a',
                Trigger: 'order-placed',
                IdempotencyId: 'ingress-1',
                Payload: '{"orderId":"o-1"}',
                Kind: OccurrenceKind.Application,
                ApplicationScope: false
            }
        }]);
    });

    it.each([
        ['an empty', ''],
        ['a blank', ' ']
    ])('should refuse a reply with %s occurrence identity', async (_, id) => {
        const kernel = new a_kernel_occurrences_service();
        kernel.ingressId = id;
        (await kernel.occurrences.record('order-placed', {}, 'ingress-1').catch(caught => caught)).should.be.instanceOf(TriggerNotValid);
    });

    it('should refuse an ingress status it does not know', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.ingressStatus = 99 as OccurrenceIngressStatus;
        (await kernel.occurrences.record('order-placed', {}, 'ingress-1').catch(caught => caught)).should.be.instanceOf(TriggerNotValid);
    });
});

describe('when recording an occurrence that cannot be sent', () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;

    it.each([
        ['a blank trigger', '\u0085', {}, 'ingress-1'],
        ['a blank idempotency identity', 'order-placed', {}, ' '],
        ['the startup lifecycle trigger', 'startup', {}, 'ingress-1'],
        ['the shutdown lifecycle trigger', 'shutdown', {}, 'ingress-1'],
        ['a payload JSON cannot represent', 'order-placed', undefined, 'ingress-1'],
        ['a circular payload', 'order-placed', circular, 'ingress-1']
    ])('should refuse %s without calling the kernel', async (_, trigger, payload, idempotencyId) => {
        const kernel = new a_kernel_occurrences_service();
        (await kernel.occurrences.record(trigger, payload, idempotencyId).catch(caught => caught)).should.be.instanceOf(TriggerNotValid);
        kernel.calls.should.be.empty;
    });

    it('should refuse without calling the kernel when occurrence support is not advertised', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = ['effect-receipts'];
        (await kernel.occurrences.record('order-placed', {}, 'ingress-1').catch(caught => caught)).should.be.instanceOf(OccurrencesNotSupported);
        kernel.calls.should.be.empty;
    });

    it('should refuse once, without resending, when the kernel does not implement the call', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.unimplemented = true;
        (await kernel.occurrences.record('order-placed', {}, 'ingress-1').catch(caught => caught)).should.be.instanceOf(OccurrencesNotSupported);
        kernel.calls.should.have.length(1);
    });

    it('should surface a transport failure without resending', async () => {
        const kernel = new a_kernel_occurrences_service();
        const failure = new ClientError('/Occurrences/RecordOccurrence', Status.UNAVAILABLE, 'gone');
        kernel.connection.occurrences.recordOccurrence = async request => {
            kernel.calls.push({ operation: 'recordOccurrence', request });
            throw failure;
        };
        (await kernel.occurrences.record('order-placed', {}, 'ingress-1').catch(caught => caught)).should.equal(failure);
        kernel.calls.should.have.length(1);
    });
});
