// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { CommandResult, QueryResultIEnumerableWebhookSigningPublicKeyResponse } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { ChronicleCallFailed } from '../../connection/callResults.js';
import { a_signing_service } from './given/a_signing_service.js';

const diagnostic = 'untrusted diagnostic canary';
const failure = { IsAuthorized: false, ExceptionMessages: [diagnostic] };

describe('when a signing RPC fails', () => {
    it.each([
        ['key retrieval', (context: a_signing_service) => {
            context.getWebhookSigningKeys.mockResolvedValue(QueryResultIEnumerableWebhookSigningPublicKeyResponse.fromPartial(failure));
            return context.webhooks.getSigningKeys();
        }],
        ['rotation', (context: a_signing_service) => {
            context.rotateWebhookSigningKey.mockResolvedValue(CommandResult.fromPartial(failure));
            return context.webhooks.rotateSigningKey();
        }],
        ['transport', (context: a_signing_service) => {
            context.getWebhookSigningKeys.mockRejectedValue(new Error(diagnostic));
            return context.webhooks.getSigningKeys();
        }]
    ] as const)('should reject %s without exposing diagnostics', async (_name, call) => {
        const result = call(new a_signing_service());
        await expect(result).rejects.toBeInstanceOf(ChronicleCallFailed);
        await expect(result).rejects.not.toThrow(diagnostic);
    });
});
