// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Why a webhook delivery was not accepted. */
export enum WebhookSignatureFailure {
    /** The signature was accepted. */
    None = 'none',
    /** A required header was missing or empty. */
    MissingHeader = 'missingHeader',
    /** The timestamp was not a canonical Unix seconds integer. */
    InvalidTimestamp = 'invalidTimestamp',
    /** The timestamp was too far from the current time. */
    TimestampOutsideTolerance = 'timestampOutsideTolerance',
    /** The delivery identifier could not be framed. */
    InvalidId = 'invalidId',
    /** The header held no signature of a supported version. */
    NoSupportedSignature = 'noSupportedSignature',
    /** No usable signature verified, or the header exceeded the size limit. */
    SignatureMismatch = 'signatureMismatch'
}

/** The outcome of verifying a signed webhook delivery. */
export interface WebhookSignatureVerificationResult {
    /** Whether the delivery is authentic and recent. */
    readonly isValid: boolean;
    /** The reason for rejection, or {@link WebhookSignatureFailure.None} on success. */
    readonly failure: WebhookSignatureFailure;
    /** The matching configured key's identifier, when valid. */
    readonly keyId?: string;
}
