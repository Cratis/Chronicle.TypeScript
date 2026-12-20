// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, expect, it } from 'vitest';
import { WebhookSignatureFailure, WebhookSignatureVerifier } from '../../index.js';
import { a_signed_delivery } from './given/a_signed_delivery.js';

chai.should();

describe('when receiving malformed input', () => {
    let delivery: a_signed_delivery;
    let verifier: WebhookSignatureVerifier;

    beforeEach(() => {
        delivery = new a_signed_delivery();
        verifier = new WebhookSignatureVerifier([delivery.key], { now: () => delivery.now });
    });

    it.each([
        ['missing id', { id: undefined }, WebhookSignatureFailure.MissingHeader],
        ['empty timestamp', { timestamp: '' }, WebhookSignatureFailure.MissingHeader],
        ['missing signature', { signature: null }, WebhookSignatureFailure.MissingHeader],
        ['separator in the id', { id: 'a.b' }, WebhookSignatureFailure.InvalidId],
        ['ill-formed UTF-16 id', { id: '\uD800' }, WebhookSignatureFailure.InvalidId],
        ['noncanonical timestamp', { timestamp: '01735785345' }, WebhookSignatureFailure.InvalidTimestamp],
        ['out-of-range timestamp', { timestamp: '9223372036854775808' }, WebhookSignatureFailure.InvalidTimestamp],
        ['unsupported version', { signature: 'v1,AAAA' }, WebhookSignatureFailure.NoSupportedSignature],
        ['short signature', { signature: 'v1a,AAAA' }, WebhookSignatureFailure.SignatureMismatch],
        ['oversized header', { signature: 'x'.repeat(4097) }, WebhookSignatureFailure.SignatureMismatch]
    ] as const)('should reject %s', (_name, headers, expected) => {
        const { id, timestamp, signature } = { ...delivery, ...headers };
        verifier.verify(id, timestamp, signature, delivery.body).failure.should.equal(expected);
    });

    it('should not accept invalid base64 that Node would otherwise decode', () => {
        const { id, timestamp, signature, body } = delivery;
        verifier.verify(id, timestamp, `${signature.slice(0, 12)}!${signature.slice(12)}`, body)
            .failure.should.equal(WebhookSignatureFailure.SignatureMismatch);
    });

    it('should reject an invalid configured key without including it in the error', () => {
        const publicKey = 'whpk_invalid-key-canary';
        const createVerifier = () => new WebhookSignatureVerifier([publicKey]);
        expect(createVerifier).toThrow(TypeError);
        expect(createVerifier).not.toThrow(publicKey);
    });
});
