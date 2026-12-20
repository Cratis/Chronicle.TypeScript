// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    QueryResultIEnumerableWebhookSigningPublicKeyResponse,
    WebhookSigningAlgorithm,
    WebhookSigningKeyStatus as ContractKeyStatus
} from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, expect, it } from 'vitest';
import { type WebhookSigningPublicKey, WebhookSigningKeyStatus } from '../../index.js';
import { a_signing_service } from './given/a_signing_service.js';

chai.should();

describe('when getting signing keys', () => {
    let context: a_signing_service;
    let keys: WebhookSigningPublicKey[];

    beforeEach(async () => {
        context = new a_signing_service();
        const CreatedAt = { Value: '2025-01-02T03:04:05.1234567+02:00' };
        context.getWebhookSigningKeys.mockResolvedValue(QueryResultIEnumerableWebhookSigningPublicKeyResponse.fromPartial({
            IsAuthorized: true,
            Data: [
                { KeyId: 'current', PublicKey: 'public-key-current', Status: ContractKeyStatus.Active, CreatedAt },
                {
                    KeyId: 'previous', PublicKey: 'public-key-previous', Status: ContractKeyStatus.Overlap, CreatedAt,
                    OverlapEndsAt: { Value: '2025-01-03T01:00:00+00:00' }
                },
                { KeyId: 'retired', Status: ContractKeyStatus.Retired },
                { KeyId: 'hmac', Algorithm: WebhookSigningAlgorithm.HmacSha256 }
            ]
        }));
        keys = await context.webhooks.getSigningKeys();
    });

    it('should query the selected event store', () => {
        expect(context.getWebhookSigningKeys).toHaveBeenCalledExactlyOnceWith({ EventStore: 'store' });
    });

    it('should return the active and overlapping Ed25519 keys', () => {
        keys.should.deep.equal([
            {
                keyId: 'current', status: WebhookSigningKeyStatus.Active, publicKey: 'public-key-current',
                createdAt: new Date('2025-01-02T01:04:05.123Z'), overlapEndsAt: undefined
            },
            {
                keyId: 'previous', status: WebhookSigningKeyStatus.Overlap, publicKey: 'public-key-previous',
                createdAt: new Date('2025-01-02T01:04:05.123Z'), overlapEndsAt: new Date('2025-01-03T01:00:00Z')
            }
        ]);
    });
});
