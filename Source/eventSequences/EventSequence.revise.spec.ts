// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { causationManager, CausationType } from '../auditing/index.js';
import { ChronicleCallFailed } from '../connection/callResults.js';
import type { ChronicleConnection } from '../connection/index.js';
import { eventType } from '../events/eventTypeDecorator.js';
import { Identity, identityProvider } from '../identity/index.js';
import type { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import { EventSequence } from './EventSequence.js';
import { EventSequenceId } from './EventSequenceId.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import { RevisionsNotSupported } from './RevisionsNotSupported.js';
import { ClientError, Status } from 'nice-grpc-common';

@eventType('revision-event', 2)
class Revised {
    constructor(readonly value: string) {}
}

function setup() {
    const revise = vi.fn().mockResolvedValue({ IsAuthorized: true });
    const connection = { eventSequences: { revise } } as unknown as ChronicleConnection;
    return { revise, sequence: new EventSequence(new EventSequenceId('outbox'), 'store', 'namespace', connection, {} as IUnitOfWorkManager) };
}

const number = new EventSequenceNumber(42n);

describe('when revising an event', () => {
    it('should send the replacement content and current causation and identity without appending', async () => {
        const { revise, sequence } = setup();
        const result = await identityProvider.run(new Identity('actor', 'Actor'), () =>
            causationManager.run(new CausationType('Correction'), { reason: 'typo' }, () => sequence.revise(number, new Revised('corrected'))));

        expect(result).toBeUndefined();
        expect(revise).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            EventStore: 'store', Namespace: 'namespace', EventSequenceId: 'outbox', SequenceNumber: 42n,
            EventType: { Id: 'revision-event', Generation: 2, Tombstone: false }, CausedBy: expect.objectContaining({ Subject: 'actor' }),
            Causation: expect.arrayContaining([expect.objectContaining({ Type: 'Correction', Properties: { reason: 'typo' } })])
        }));
        expect(JSON.parse(revise.mock.calls[0][0].Content)).toEqual({ value: 'corrected' });
    });

    it('should reject an unknown event type before sending the request', async () => {
        const { revise, sequence } = setup();
        await expect(sequence.revise(number, {})).rejects.toBeInstanceOf(Error);
        expect(revise).not.toHaveBeenCalled();
    });

    it('should surface a kernel refusal rather than reporting a revision', async () => {
        const { revise, sequence } = setup();
        revise.mockResolvedValue({ IsAuthorized: false });
        await expect(sequence.revise(number, new Revised('corrected'))).rejects.toBeInstanceOf(ChronicleCallFailed);
    });

    it('should report a kernel without revisions as not supported', async () => {
        const { revise, sequence } = setup();
        revise.mockRejectedValue(new ClientError('/EventSequences/Revise', Status.UNIMPLEMENTED, 'unknown service'));
        await expect(sequence.revise(number, new Revised('corrected'))).rejects.toBeInstanceOf(RevisionsNotSupported);
    });

    it('should pass other transport failures through unchanged', async () => {
        const { revise, sequence } = setup();
        const failure = new ClientError('/EventSequences/Revise', Status.UNAVAILABLE, 'down');
        revise.mockRejectedValue(failure);
        await expect(sequence.revise(number, new Revised('corrected'))).rejects.toBe(failure);
    });
});
