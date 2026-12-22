// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    type WebhookDefinition,
    WebhookSigningAlgorithm,
    WebhookSigningKeyStatus as ContractKeyStatus,
    WebhookSigningMode,
    type WebhookSigningPublicKeyResponse
} from '@cratis/chronicle.contracts';
import { Constructor } from '@cratis/fundamentals';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { ChronicleConnection } from '../connection/index.js';
import { IncompatibleChronicleServer } from '../connection/IncompatibleChronicleServer.js';
import { type CallResultLike, ChronicleCallFailed, ensureCommandSuccess, ensureQuerySuccess, isCallSuccess } from '../connection/callResults.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { IEventTypes } from '../events/IEventTypes.js';
import { IWebhook } from './IWebhook.js';
import { IWebhookDefinitionBuilder } from './IWebhookDefinitionBuilder.js';
import { IWebhooks } from './IWebhooks.js';
import { WebhookDefinitionBuilder } from './WebhookDefinitionBuilder.js';
import { WebhookId } from './WebhookId.js';
import { type WebhookSigningPublicKey, WebhookSigningKeyStatus } from './WebhookSigningPublicKey.js';
import { WebhookTargetUrl } from './WebhookTargetUrl.js';
import { getWebhookMetadata } from './webhook.js';

/** A reconnect during the signing check repeats it on the new transport; a connection that keeps changing is refused. */
const maxSigningCheckAttempts = 3;

/**
 * Implements {@link IWebhooks}.
 */
export class Webhooks implements IWebhooks {
    private readonly _discovered = new Map<string, WebhookDefinition>();

    /**
     * Creates a new {@link Webhooks} instance.
     * @param _eventStore - Event store name.
     * @param _connection - Chronicle connection.
     * @param _eventTypes - Event types manager.
     * @param _clientArtifacts - Client artifacts provider.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _connection: ChronicleConnection,
        private readonly _eventTypes: IEventTypes,
        private readonly _clientArtifacts: IClientArtifactsProvider
    ) {}

    /** @inheritdoc */
    async discover(): Promise<void> {
        this._discovered.clear();
        for (const type of this._clientArtifacts.webhooks) {
            const metadata = getWebhookMetadata(type);
            if (!metadata) {
                continue;
            }

            const definition = this.buildDefinition(type, metadata.id, metadata.targetUrl, undefined, metadata.eventSequenceId);
            this._discovered.set(metadata.id.value, definition);
        }
    }

    /** @inheritdoc */
    async registerDiscovered(): Promise<void> {
        if (this._discovered.size === 0) {
            await this.discover();
        }

        if (this._discovered.size === 0) {
            return;
        }

        await this.addWebhooks('register discovered webhooks', [...this._discovered.values()]);
    }

    /** @inheritdoc */
    async register(
        webhookId: WebhookId | string,
        targetUrl: WebhookTargetUrl | string,
        configure: (builder: IWebhookDefinitionBuilder) => void
    ): Promise<void> {
        const definition = this.buildDefinition(
            undefined,
            typeof webhookId === 'string' ? new WebhookId(webhookId) : webhookId,
            typeof targetUrl === 'string' ? new WebhookTargetUrl(targetUrl) : targetUrl,
            configure
        );

        await this.addWebhooks('register webhook', [definition]);
    }

    /** @inheritdoc */
    async getWebhooks(): Promise<WebhookDefinition[]> {
        const response = await this._connection.webhooks.getWebhooks({ EventStore: this._eventStore });
        const details = ensureQuerySuccess('get webhooks', response) ?? [];

        // The kernel does not return authorization details on read-back, so the reconstructed target
        // always carries no authorization, mirroring the C# client's WebhookTarget mapping.
        return details.map(webhook => ({
            EventSequenceId: webhook.EventSequenceId,
            Identifier: webhook.Identifier,
            EventTypes: webhook.EventTypes,
            Target: {
                Url: webhook.Url,
                Authorization: undefined,
                Headers: webhook.Headers,
                ManagedIdentity: undefined
            },
            IsReplayable: webhook.IsReplayable,
            IsActive: webhook.IsActive,
            IsNotReplayable: !webhook.IsReplayable,
            IsInactive: !webhook.IsActive,
            GenerationDelivery: webhook.GenerationDelivery,
            Signing: webhook.Signing
        }));
    }

    /** @inheritdoc */
    async getSigningKeys(): Promise<WebhookSigningPublicKey[]> {
        const response = await signingCall('get webhook signing keys', () =>
            this._connection.webhooks.getWebhookSigningKeys({ EventStore: this._eventStore }));
        return response.Data.filter(isPublishedEd25519Key).map(toPublicKey);
    }

    /** @inheritdoc */
    async rotateSigningKey(overlapSeconds?: number): Promise<void> {
        await signingCall('rotate webhook signing key', () => this._connection.webhooks.rotateWebhookSigningKey({
            EventStore: this._eventStore,
            UseSpecifiedOverlap: overlapSeconds !== undefined,
            OverlapSeconds: overlapSeconds ?? 0
        }));
    }

    /** @inheritdoc */
    async remove(webhookId: WebhookId | string): Promise<void> {
        const id = typeof webhookId === 'string' ? webhookId : webhookId.value;
        ensureCommandSuccess('remove webhook', await this._connection.webhooks.removeWebhooks({
            EventStore: this._eventStore,
            Webhooks: [id]
        }));
    }

    private async addWebhooks(operation: string, definitions: WebhookDefinition[]): Promise<void> {
        const signed = definitions.some(definition => definition.Signing === WebhookSigningMode.WEBHOOK_SIGNING_MODE_Ed25519);
        const webhooks = signed ? await this.webhooksClientSupportingSigning() : this._connection.webhooks;
        ensureCommandSuccess(operation, await webhooks.addWebhooks({
            EventStore: this._eventStore,
            Webhooks: definitions
        }));
    }

    /**
     * The kernel does not advertise signing in CheckCompatibility, so the input message it actually decodes is checked.
     * The write client is taken from the same transport the check answered on: a kernel reached after a reconnect may
     * ignore the signing mode, so a check is repeated on the new transport rather than trusted across it.
     */
    private async webhooksClientSupportingSigning(): Promise<ChronicleConnection['webhooks']> {
        for (let attempt = 0; attempt < maxSigningCheckAttempts; attempt++) {
            const transportGeneration = this._connection.transportGeneration;
            const { SchemaDefinition } = await this._connection.connections.getDescriptorSet({});
            if (this._connection.transportGeneration !== transportGeneration) continue;
            const definition = /\bmessage\s+WebhookDefinition\s*\{([^}]*)\}/.exec(SchemaDefinition)?.[1] ?? '';
            if (!/\bWebhookSigningMode\s+Signing\s*=\s*10\s*;/.test(definition)) {
                throw new IncompatibleChronicleServer('The Chronicle kernel does not support signed webhook registration.');
            }
            return this._connection.webhooks;
        }
        throw new IncompatibleChronicleServer('The Chronicle connection changed while checking signed webhook registration support.');
    }

    private buildDefinition(
        type: Constructor | undefined,
        id: WebhookId,
        targetUrl: WebhookTargetUrl,
        configure: ((builder: IWebhookDefinitionBuilder) => void) | undefined,
        eventSequenceId?: string
    ): WebhookDefinition {
        const builder = new WebhookDefinitionBuilder(this._eventTypes);
        configure?.(builder);

        if (type) {
            const instance = new (type as new () => IWebhook)();
            instance.define(builder);
        }

        if (eventSequenceId) {
            builder.onEventSequence(new EventSequenceId(eventSequenceId));
        }

        return builder.build(id, targetUrl);
    }
}

function isPublishedEd25519Key(key: WebhookSigningPublicKeyResponse): boolean {
    return key.Algorithm === WebhookSigningAlgorithm.WEBHOOK_SIGNING_ALGORITHM_Ed25519 &&
        key.Status !== ContractKeyStatus.Retired;
}

function toPublicKey(key: WebhookSigningPublicKeyResponse): WebhookSigningPublicKey {
    return {
        keyId: key.KeyId,
        status: key.Status === ContractKeyStatus.Active ? WebhookSigningKeyStatus.Active : WebhookSigningKeyStatus.Overlap,
        publicKey: key.PublicKey,
        createdAt: new Date(key.CreatedAt?.Value ?? ''),
        overlapEndsAt: key.OverlapEndsAt ? new Date(key.OverlapEndsAt.Value) : undefined
    };
}

async function signingCall<T extends CallResultLike>(operation: string, invoke: () => Promise<T>): Promise<T> {
    try {
        const result = await invoke();
        if (isCallSuccess(result)) return result;
    } catch {
        // Transport diagnostics are no safer to surface than diagnostics in the response envelope.
    }
    throw new ChronicleCallFailed(operation, { ValidationResults: [], ExceptionMessages: [] });
}
