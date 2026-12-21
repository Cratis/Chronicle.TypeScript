// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { WebhookSigningMode as ContractSigningMode } from '@cratis/chronicle.contracts';
import { chai, describe, expect, it } from 'vitest';
import { IncompatibleChronicleServer, webhook, WebhookSigningMode, type IWebhookDefinitionBuilder } from '../../index.js';
import { a_webhook_registration } from './given/a_webhook_registration.js';

chai.should();

function configureSigning(builder: IWebhookDefinitionBuilder): void {
    builder.withSigning!(WebhookSigningMode.Ed25519);
}

@webhook('audit', 'https://example.test/audit')
class SignedAuditWebhook {
    define = configureSigning;
}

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

    it.each([
        ['direct', (context: a_webhook_registration) => context.webhooks.register('audit', 'https://example.test/audit', configureSigning)],
        ['discovered', (context: a_webhook_registration) => context.webhooks.registerDiscovered()]
    ] as const)('should refuse %s signed registration before writing on an unsupported kernel', async (_path, register) => {
        const schema = `message WebhookDefinition { string Identifier = 2; }
message WebhookDetailsResponse { WebhookSigningMode Signing = 10; }`;
        const context = new a_webhook_registration(schema, [SignedAuditWebhook]);

        await expect(register(context)).rejects.toBeInstanceOf(IncompatibleChronicleServer);
        expect(context.sent.Webhooks).toHaveLength(0);
    });
});
