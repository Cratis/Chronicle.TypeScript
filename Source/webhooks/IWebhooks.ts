// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { WebhookDefinition } from '@cratis/chronicle.contracts';
import { IWebhookDefinitionBuilder } from './IWebhookDefinitionBuilder.js';
import { WebhookId } from './WebhookId.js';
import type { WebhookSigningPublicKey } from './WebhookSigningPublicKey.js';
import { WebhookTargetUrl } from './WebhookTargetUrl.js';

/**
 * Defines the API for working with webhooks.
 */
export interface IWebhooks {
    /**
     * Discovers all webhooks from registered client artifacts.
     */
    discover(): Promise<void>;

    /**
     * Registers all discovered webhooks with the Chronicle Kernel.
     */
    registerDiscovered(): Promise<void>;

    /**
     * Registers a single webhook.
     * @param webhookId - Webhook identifier.
     * @param targetUrl - Webhook target URL.
     * @param configure - Function to configure the webhook definition.
     */
    register(
        webhookId: WebhookId | string,
        targetUrl: WebhookTargetUrl | string,
        configure: (builder: IWebhookDefinitionBuilder) => void
    ): Promise<void>;

    /**
     * Gets all registered webhooks for the event store.
     */
    getWebhooks(): Promise<WebhookDefinition[]>;

    /**
     * Gets the active and overlapping Ed25519 public signing keys for the event store.
     * Optional for compatibility with custom implementations; the SDK manager always provides it.
     */
    getSigningKeys?(): Promise<WebhookSigningPublicKey[]>;

    /**
     * Rotates the signing key for the event store. Requires kernel administrator authorization.
     * Optional for compatibility with custom implementations; the SDK manager always provides it.
     * @param overlapSeconds - How long to keep the previous key usable, from zero to 30 days in seconds.
     * Omit to use the kernel's 24-hour default. Zero retires the previous key immediately.
     */
    rotateSigningKey?(overlapSeconds?: number): Promise<void>;

    /**
     * Removes a webhook by identifier.
     * @param webhookId - Webhook identifier.
     */
    remove(webhookId: WebhookId | string): Promise<void>;
}
