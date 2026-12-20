// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** HTTP headers on a Chronicle signed webhook delivery. */
export const WebhookSigningHeaders = {
    /** The signed delivery identifier. */
    Id: 'webhook-id',
    /** The signed attempt time in Unix seconds. */
    Timestamp: 'webhook-timestamp',
    /** Space-separated `version,base64` signatures. */
    Signature: 'webhook-signature',
    /** The first signer's key identifier, advisory only and not used to verify trust. */
    KeyId: 'Cratis-Key-Id'
} as const;
