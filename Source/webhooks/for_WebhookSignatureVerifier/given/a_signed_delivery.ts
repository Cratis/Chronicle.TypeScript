// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { generateKeyPairSync, sign } from 'node:crypto';
import { type WebhookSigningPublicKey, WebhookSigningKeyStatus } from '../../../index.js';

export class a_signed_delivery {
    readonly now = Date.parse('2025-01-02T03:04:05Z');
    readonly timestamp = String(this.now / 1000);
    readonly id = 'réception-🧾';
    readonly body = Buffer.from([0x7b, 0x00, 0xff, 0x0a, 0x7d]);
    readonly key: WebhookSigningPublicKey;
    readonly signature: string;
    readonly wrongPublicKey: string;

    constructor() {
        const { publicKey, privateKey } = generateKeyPairSync('ed25519');
        this.key = {
            keyId: 'previous', status: WebhookSigningKeyStatus.Active,
            publicKey: `whpk_${publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64')}`,
            createdAt: new Date(this.now)
        };
        const signed = Buffer.concat([Buffer.from(`${this.id}.${this.timestamp}.`, 'utf8'), this.body]);
        this.signature = `v1a,${sign(null, signed, privateKey).toString('base64')}`;
        const other = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' });
        this.wrongPublicKey = `whpk_${other.subarray(-32).toString('base64')}`;
    }
}
