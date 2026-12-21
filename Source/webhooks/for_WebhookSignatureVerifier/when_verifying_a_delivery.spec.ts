// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { WebhookSignatureFailure, WebhookSignatureVerifier, WebhookSigningKeyStatus } from '../../index.js';
import { a_signed_delivery } from './given/a_signed_delivery.js';

chai.should();

describe('when verifying a delivery', () => {
    let delivery: a_signed_delivery;

    beforeEach(() => {
        delivery = new a_signed_delivery();
    });

    it('should identify the trusted key even if other signature entries are unsupported or malformed', () => {
        const { key, now, id, timestamp, signature, body } = delivery;
        const verifier = new WebhookSignatureVerifier([key], { now: () => now });
        verifier.verify(id, timestamp, `v9,ignored v1a,bogus ${signature}`, body).should.deep.equal({
            isValid: true, failure: WebhookSignatureFailure.None, keyId: key.keyId
        });
    });

    it('should accept a signature from a pinned public key', () => {
        const { key, now, id, timestamp, signature, body } = delivery;
        const verifier = new WebhookSignatureVerifier([key.publicKey], { now: () => now });
        verifier.verify(id, timestamp, signature, body).isValid.should.equal(true);
    });

    it.each(['body', 'key', 'id', 'timestamp'] as const)('should reject a wrong %s', changed => {
        const { key, now, id, timestamp, signature, body, wrongPublicKey } = delivery;
        const verifier = new WebhookSignatureVerifier([changed === 'key' ? { ...key, publicKey: wrongPublicKey } : key], { now: () => now });
        const result = verifier.verify(
            changed === 'id' ? `${id}2` : id,
            changed === 'timestamp' ? String(now / 1000 + 1) : timestamp,
            signature,
            changed === 'body' ? Buffer.concat([body, Buffer.of(0)]) : body
        );
        result.should.deep.equal({ isValid: false, failure: WebhookSignatureFailure.SignatureMismatch });
    });

    it.each([300, -300, 301, -301])('should apply the five-minute tolerance at %s seconds', seconds => {
        const { key, now, id, timestamp, signature, body } = delivery;
        const verifier = new WebhookSignatureVerifier([key], { now: () => now + seconds * 1000 });
        const result = verifier.verify(id, timestamp, signature, body);
        result.failure.should.equal(Math.abs(seconds) <= 300 ? WebhookSignatureFailure.None : WebhookSignatureFailure.TimestampOutsideTolerance);
    });

    it.each([
        ['during overlap', WebhookSigningKeyStatus.Overlap, 1, true],
        ['at overlap expiry', WebhookSigningKeyStatus.Overlap, 0, false],
        ['without an overlap end', WebhookSigningKeyStatus.Overlap, undefined, false],
        ['when retired', WebhookSigningKeyStatus.Retired, 1, false]
    ] as const)('should apply key status %s', (_reason, status, remainingMs, isValid) => {
        const { key, now, id, timestamp, signature, body, wrongPublicKey } = delivery;
        const verifier = new WebhookSignatureVerifier([
            { ...key, keyId: 'current', publicKey: wrongPublicKey },
            { ...key, status, overlapEndsAt: remainingMs === undefined ? undefined : new Date(now + remainingMs) }
        ], { now: () => now });
        verifier.verify(id, timestamp, signature, body).isValid.should.equal(isValid);
    });
});
