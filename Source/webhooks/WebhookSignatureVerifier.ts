// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import { WebhookSignatureFailure as Failure, type WebhookSignatureVerificationResult } from './WebhookSignatureVerificationResult.js';
import { type WebhookSigningPublicKey, WebhookSigningKeyStatus } from './WebhookSigningPublicKey.js';

const publicKeyPrefix = 'whpk_';
const signaturePrefix = 'v1a,';
const maxSignatureHeaderLength = 4096;
const defaultToleranceMs = 5 * 60 * 1000;
const maxTimestamp = '9223372036854775807';
// RFC 8410 SubjectPublicKeyInfo header for a raw 32-byte Ed25519 public key.
const ed25519Spki = Buffer.from('302a300506032b6570032100', 'hex');

type Header = string | null | undefined;
type DeliveryHeaders = readonly [Header, Header, Header];

type TrustedKey = {
    keyId: string;
    key: KeyObject;
    status: WebhookSigningKeyStatus;
    overlapEndsAt: number;
};

/** Options for {@link WebhookSignatureVerifier}. */
export interface WebhookSignatureVerifierOptions {
    /** Maximum timestamp skew in either direction, in milliseconds. Defaults to five minutes. */
    readonly toleranceMs?: number;
    /** Time source returning Unix milliseconds. Defaults to `Date.now`. */
    readonly now?: () => number;
}

/** Verifies Chronicle Ed25519 webhook deliveries against a snapshot of the trusted public keys. */
export class WebhookSignatureVerifier {
    readonly #keys: TrustedKey[];
    readonly #toleranceMs: number;
    readonly #now: () => number;

    /**
     * Creates a verifier from key records or pinned `whpk_` public keys.
     * @param keys - Trusted signing keys. A pinned key is always active and is its own identifier.
     * @param options - Optional clock and timestamp tolerance.
     */
    constructor(keys: Iterable<WebhookSigningPublicKey | string>, options: WebhookSignatureVerifierOptions = {}) {
        this.#keys = Array.from(keys, importKey);
        if (!this.#keys.length) throw new TypeError('At least one webhook signing public key is required.');
        this.#toleranceMs = options.toleranceMs ?? defaultToleranceMs;
        if (!Number.isFinite(this.#toleranceMs) || this.#toleranceMs < 0) {
            throw new RangeError('Webhook signature tolerance must be finite and non-negative.');
        }
        this.#now = options.now ?? Date.now;
    }

    /**
     * Verifies the original body bytes against the signed headers. Any trusted, still-usable key may match.
     * @param idHeader - The `webhook-id` header.
     * @param timestampHeader - The `webhook-timestamp` header.
     * @param signatureHeader - The `webhook-signature` header.
     * @param body - The unmodified request body, before parsing.
     * @returns The verification outcome, without echoing rejected inputs.
     */
    verify(idHeader: Header, timestampHeader: Header, signatureHeader: Header, body: Uint8Array): WebhookSignatureVerificationResult {
        const headers: DeliveryHeaders = [idHeader, timestampHeader, signatureHeader];
        if (!hasRequiredHeaders(headers)) return rejected(Failure.MissingHeader);
        const [id, timestamp, signature] = headers;
        if (id.includes('.')) return rejected(Failure.InvalidId);

        const now = this.#now();
        const timestampFailure = validateTimestamp(timestamp, now, this.#toleranceMs);
        if (timestampFailure !== Failure.None) return rejected(timestampFailure);

        const candidates = parseSignatures(signature);
        if (typeof candidates === 'string') return rejected(candidates);

        // With the Unicode flag, this matches only unpaired UTF-16 surrogates.
        if (/[\uD800-\uDFFF]/u.test(id)) return rejected(Failure.InvalidId);
        const message = Buffer.concat([Buffer.from(`${id}.${timestamp}.`, 'utf8'), body]);
        const match = this.#keys.find(key => isUsable(key, now) && candidates.some(candidate => verifySignature(message, key.key, candidate)));
        return match
            ? { isValid: true, failure: Failure.None, keyId: match.keyId }
            : rejected(Failure.SignatureMismatch);
    }
}

function hasRequiredHeaders(headers: DeliveryHeaders): headers is readonly [string, string, string] {
    return headers.every(header => typeof header === 'string' && header.length > 0);
}

function rejected(failure: Failure): WebhookSignatureVerificationResult {
    return { isValid: false, failure };
}

function validateTimestamp(timestamp: string, now: number, toleranceMs: number): Failure {
    const canonical = /^(?:0|[1-9][0-9]{0,18})$/.test(timestamp);
    const tooLarge = timestamp.length === maxTimestamp.length && timestamp > maxTimestamp;
    if (!canonical || tooLarge) return Failure.InvalidTimestamp;

    const skewMs = Math.abs(Math.floor(now / 1000) - Number(timestamp)) * 1000;
    return skewMs <= toleranceMs ? Failure.None : Failure.TimestampOutsideTolerance;
}

function isUsable(key: TrustedKey, now: number): boolean {
    return key.status === WebhookSigningKeyStatus.Active ||
        (key.status === WebhookSigningKeyStatus.Overlap && key.overlapEndsAt > now);
}

function parseSignatures(signature: string): Buffer[] | Failure {
    if (signature.length > maxSignatureHeaderLength) return Failure.SignatureMismatch;
    const supported = signature.split(' ').filter(entry => entry.startsWith(signaturePrefix));
    if (!supported.length) return Failure.NoSupportedSignature;
    const decoded = supported.flatMap(entry => decodeBase64(entry.slice(signaturePrefix.length), 64) ?? []);
    return decoded.length ? decoded : Failure.SignatureMismatch;
}

function verifySignature(message: Buffer, key: KeyObject, signature: Buffer): boolean {
    try {
        // Ed25519 verification stays in Node crypto; there is no locally computed MAC to compare.
        return verify(null, message, key, signature);
    } catch {
        return false;
    }
}

function importKey(key: WebhookSigningPublicKey | string): TrustedKey {
    if (typeof key === 'string') {
        return { keyId: key, key: decodeKey(key), status: WebhookSigningKeyStatus.Active, overlapEndsAt: Number.NaN };
    }
    return {
        keyId: key.keyId, key: decodeKey(key.publicKey), status: key.status,
        overlapEndsAt: key.overlapEndsAt?.getTime() ?? Number.NaN
    };
}

function decodeKey(publicKey: string): KeyObject {
    const bytes = publicKey?.startsWith(publicKeyPrefix) && decodeBase64(publicKey.slice(publicKeyPrefix.length), 32);
    if (!bytes) throw new TypeError('Invalid webhook signing public key.');
    try {
        return createPublicKey({ key: Buffer.concat([ed25519Spki, bytes]), type: 'spki', format: 'der' });
    } catch {
        throw new TypeError('Invalid webhook signing public key.');
    }
}

function decodeBase64(value: string, byteLength: number): Buffer | undefined {
    // Match Convert.TryFromBase64String's whitespace handling without Node's lenient decoding of malformed input.
    const encoded = value.replace(/[ \t\r\n]/g, '');
    if (encoded.length !== 4 * Math.ceil(byteLength / 3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return undefined;
    const bytes = Buffer.from(encoded, 'base64');
    return bytes.length === byteLength ? bytes : undefined;
}
