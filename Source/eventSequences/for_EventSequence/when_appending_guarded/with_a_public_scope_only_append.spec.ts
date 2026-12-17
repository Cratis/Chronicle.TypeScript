// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import type { IUnitOfWorkManager } from '../../../transactions/IUnitOfWorkManager.js';
import { EventSequence } from '../../EventSequence.js';
import { EventSequenceId } from '../../EventSequenceId.js';

chai.should();

describe('when a public appendMany has scopes but no events', () => {
    let failure: unknown;
    let append: ReturnType<typeof vi.fn>;
    beforeEach(async () => {
        append = vi.fn();
        const connection = { eventSequences: { appendManyForEventSources: append } } as unknown as ChronicleConnection;
        const sequence = new EventSequence(EventSequenceId.eventLog, 'store', 'ns', connection, {} as IUnitOfWorkManager);
        failure = await sequence.appendMany([], { concurrencyScopes: { key: { sequenceNumber: 4n } } }).catch(error => error);
    });
    it('should keep rejecting the scope-only batch', () => failure!.should.be.instanceOf(Error));
    it('should not forward the request', () => append.mock.calls.should.have.length(0));
});
