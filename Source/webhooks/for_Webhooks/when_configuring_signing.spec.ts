// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { WebhookSigningMode as ContractSigningMode } from '@cratis/chronicle.contracts';
import { chai, describe, it } from 'vitest';
import { WebhookSigningMode } from '../../index.js';
import { a_webhook_registration } from './given/a_webhook_registration.js';

chai.should();

describe('when configuring signing', () => {
    it.each([
        ['omitted', undefined, ContractSigningMode.Unspecified],
        ['Ed25519', WebhookSigningMode.Ed25519, ContractSigningMode.WEBHOOK_SIGNING_MODE_Ed25519],
        ['explicitly disabled', WebhookSigningMode.None, ContractSigningMode.Disabled]
    ] as const)('should send the signing mode when %s', async (_name, mode, expected) => {
        const context = new a_webhook_registration();
        await context.webhooks.register('audit', 'https://example.test/audit', builder => {
            if (mode !== undefined) builder.withSigning!(mode);
        });
        context.sent.Webhooks[0].Signing.should.equal(expected);
    });
});
