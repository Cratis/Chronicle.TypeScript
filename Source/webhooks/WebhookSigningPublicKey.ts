// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Lifecycle status of an event store's webhook signing key. */
export enum WebhookSigningKeyStatus {
    /** The current signing key. */
    Active = 'active',
    /** A previous key usable until its overlap ends. */
    Overlap = 'overlap',
    /** A key that is no longer trusted. */
    Retired = 'retired'
}

/** The public half of an Ed25519 webhook signing key. */
export interface WebhookSigningPublicKey {
    /** The identifier assigned by the kernel. */
    readonly keyId: string;
    /** The key's lifecycle status. */
    readonly status: WebhookSigningKeyStatus;
    /** A `whpk_`-prefixed, Base64-encoded public key. */
    readonly publicKey: string;
    /** When the key was created. */
    readonly createdAt: Date;
    /** When a previous key stops being trusted. */
    readonly overlapEndsAt?: Date;
}
