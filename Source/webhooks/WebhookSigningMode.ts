// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Signing modes a webhook definition can opt into. */
export enum WebhookSigningMode {
    /** Explicitly disable signing. */
    None = 'none',
    /** Sign deliveries with the event store's Ed25519 keys. */
    Ed25519 = 'ed25519'
}
