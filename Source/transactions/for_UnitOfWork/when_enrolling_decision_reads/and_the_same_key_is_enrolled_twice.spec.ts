// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { BalanceChanged, Closure } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when committing multiple reads for the same key and an explicit scope for another key', () => {
    let scopes: object[];

    beforeEach(async () => {
        const { unit, read, registerFor, reader, setFoldPosition, append } = await a_unit_of_work_with_decision_reads();
        await registerFor(Closure);
        unit.addDecisionRead(await read());
        setFoldPosition(8n, 8n);
        unit.addDecisionRead(await reader().getDetached(Closure, 'key'));
        unit.addEvent(EventSequenceId.eventLog, 'other-key', new BalanceChanged(), { concurrencyScope: { sequenceNumber: 2n, eventSourceId: true } });
        append.mockResolvedValueOnce({ Response: { SequenceNumbers: [9n], IsSuccess: true } });
        await unit.commit();
        scopes = append.mock.calls[0][0].ConcurrencyScopes;
    });

    it('should send the combined decision scope alongside the explicit scope for the other key', () => scopes.should.have.deep.members([
        { EventSourceId: 'key', Scope: {
            EventSourceId: true, EventSourceType: '', EventStreamId: '', EventStreamType: '', SequenceNumber: 4n, ExpectsNoMatchingEvent: false,
            EventTypes: [
                { Id: 'balance-changed-for-decisions', Generation: 1, Tombstone: false },
                { Id: 'account-closed-for-decisions', Generation: 1, Tombstone: false }
            ]
        } },
        { EventSourceId: 'other-key', Scope: {
            EventSourceId: true, EventSourceType: '', EventStreamId: '', EventStreamType: '', SequenceNumber: 2n, ExpectsNoMatchingEvent: false, EventTypes: []
        } }
    ]));
});
