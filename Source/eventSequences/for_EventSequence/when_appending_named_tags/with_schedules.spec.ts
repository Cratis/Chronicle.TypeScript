// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import type { AppendManyForEventSourcesWithNamedTagsRequest } from '@cratis/chronicle.contracts';
import { NamedTag } from '../../../events/index.js';
import { NamedTagsWithRegisteredEventSourceNotSupported } from '../../NamedTagsWithRegisteredEventSourceNotSupported.js';
import { Account, a_sequence, NamedTagRecorded, registered_sources } from './given.fixture.js';

chai.should();

const schedule = () => ({ key: 'trial-expiry', due: new Date('2030-01-01T00:00:00Z'), eventSourceId: 'from', event: new NamedTagRecorded() });

describe('when appending events with named tags and schedules', () => {
    let calls: ReturnType<typeof a_sequence>;
    let request: AppendManyForEventSourcesWithNamedTagsRequest;
    beforeEach(async () => {
        calls = a_sequence();
        await calls.sequence.appendManyWithSchedules([
            { eventSourceId: 'from', event: new NamedTagRecorded(), namedTags: [new NamedTag('side', 'debit')] },
            { eventSourceId: 'audit', event: new NamedTagRecorded() }
        ], [schedule()], { namedTags: [new NamedTag('transfer', 't-1')] });
        request = calls.appendManyForEventSourcesWithNamedTags.mock.calls[0][0];
    });
    it('should use the dedicated named-tag batch call', () => calls.appendManyForEventSources.mock.calls.should.have.lengthOf(0));
    it('should send each event its own tags before the shared tags', () =>
        request.Events.map(event => event.NamedTags.map(tag => `${tag.Name}=${tag.Value}`)).should.deep.equal([
            ['side=debit', 'transfer=t-1'], ['transfer=t-1']
        ]));
    it('should carry the schedules in the same request', () => request.Schedules[0].Key.should.equal('trial-expiry'));
    it('should give the scheduled event the shared named tags', () =>
        request.Schedules[0].Event.NamedTags.should.deep.equal([{ Name: 'transfer', Value: 't-1' }]));
});

describe('when appending events without named tags and schedules', () => {
    let calls: ReturnType<typeof a_sequence>;
    beforeEach(async () => {
        calls = a_sequence();
        await calls.sequence.appendManyWithSchedules([{ eventSourceId: 'from', event: new NamedTagRecorded() }], [schedule()]);
    });
    it('should keep using the plain batch call', () => calls.appendManyForEventSources.mock.calls.should.have.lengthOf(1));
    it('should not use the named-tag batch call', () => calls.appendManyForEventSourcesWithNamedTags.mock.calls.should.have.lengthOf(0));
    it('should give the scheduled event no named tags', () =>
        calls.appendManyForEventSources.mock.calls[0][0].Schedules[0].Event.NamedTags.should.deep.equal([]));
});

describe('when appending named tags through a registered event source and schedules on an unconfirmed kernel', () => {
    let calls: ReturnType<typeof a_sequence>;
    let error: unknown;
    beforeEach(async () => {
        calls = a_sequence(registered_sources());
        calls.getKernelVersion.mockResolvedValue(undefined);
        try {
            await calls.sequence.appendManyWithSchedules(
                [{ eventSourceId: 'from', event: new NamedTagRecorded(), eventSource: Account, namedTags: [new NamedTag('side', 'debit')] }],
                [schedule()]);
        } catch (caught) {
            error = caught;
        }
    });
    it('should throw NamedTagsWithRegisteredEventSourceNotSupported', () =>
        (error instanceof NamedTagsWithRegisteredEventSourceNotSupported).should.equal(true));
    it('should send nothing', () =>
        (calls.appendManyForEventSources.mock.calls.length + calls.appendManyForEventSourcesWithNamedTags.mock.calls.length).should.equal(0));
});
