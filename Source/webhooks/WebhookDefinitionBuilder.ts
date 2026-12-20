// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EventGenerationDelivery,
    WebhookSigningMode as ContractSigningMode,
    type BasicAuthorization,
    type BearerTokenAuthorization,
    type OAuthAuthorization,
    type OneOfBasicAuthorizationBearerTokenAuthorizationOAuthAuthorization,
    type WebhookDefinition
} from '@cratis/chronicle.contracts';
import { Constructor } from '@cratis/fundamentals';
import { IEventTypes } from '../events/IEventTypes.js';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { IWebhookDefinitionBuilder } from './IWebhookDefinitionBuilder.js';
import { WebhookId } from './WebhookId.js';
import { WebhookSigningMode } from './WebhookSigningMode.js';
import { WebhookTargetUrl } from './WebhookTargetUrl.js';

/**
 * Implements {@link IWebhookDefinitionBuilder}.
 */
export class WebhookDefinitionBuilder implements IWebhookDefinitionBuilder {
    private readonly _eventTypes = new Set<Constructor>();
    private readonly _headers = new Map<string, string>();
    private _eventSequenceId = EventSequenceId.eventLog.value;
    private _authorization: OneOfBasicAuthorizationBearerTokenAuthorizationOAuthAuthorization | undefined;
    private _isReplayable = true;
    private _isActive = true;
    private _signing = ContractSigningMode.Unspecified;

    /**
     * Creates a new builder.
     * @param _registeredEventTypes - Registered event types.
     */
    constructor(private readonly _registeredEventTypes: IEventTypes) {}

    /** @inheritdoc */
    onEventSequence(eventSequenceId: EventSequenceId): IWebhookDefinitionBuilder {
        this._eventSequenceId = eventSequenceId.value;
        return this;
    }

    /** @inheritdoc */
    withBasicAuth(username: string, password: string): IWebhookDefinitionBuilder {
        const value: BasicAuthorization = {
            Username: username,
            Password: password
        };
        this._authorization = {
            Value0: value,
            Value1: undefined,
            Value2: undefined
        };
        return this;
    }

    /** @inheritdoc */
    withBearerToken(token: string): IWebhookDefinitionBuilder {
        const value: BearerTokenAuthorization = { Token: token };
        this._authorization = {
            Value0: undefined,
            Value1: value,
            Value2: undefined
        };
        return this;
    }

    /** @inheritdoc */
    withOAuth(authority: string, clientId: string, clientSecret: string, scope?: string): IWebhookDefinitionBuilder {
        const value: OAuthAuthorization = {
            Authority: authority,
            ClientId: clientId,
            ClientSecret: clientSecret,
            Scope: scope ?? ''
        };
        this._authorization = {
            Value0: undefined,
            Value1: undefined,
            Value2: value
        };
        return this;
    }

    /** @inheritdoc */
    withSigning(signing: WebhookSigningMode): IWebhookDefinitionBuilder {
        switch (signing) {
            case WebhookSigningMode.None:
                this._signing = ContractSigningMode.Disabled;
                break;
            case WebhookSigningMode.Ed25519:
                this._signing = ContractSigningMode.WEBHOOK_SIGNING_MODE_Ed25519;
                break;
            default:
                throw new RangeError('Unsupported webhook signing mode.');
        }
        return this;
    }

    /** @inheritdoc */
    withHeader(key: string, value: string): IWebhookDefinitionBuilder {
        this._headers.set(key, value);
        return this;
    }

    /** @inheritdoc */
    withEventType(eventType: Constructor): IWebhookDefinitionBuilder {
        this._eventTypes.add(eventType);
        return this;
    }

    /** @inheritdoc */
    notReplayable(): IWebhookDefinitionBuilder {
        this._isReplayable = false;
        return this;
    }

    /** @inheritdoc */
    notActive(): IWebhookDefinitionBuilder {
        this._isActive = false;
        return this;
    }

    /**
     * Builds a webhook definition.
     * When no event types are explicitly configured, all registered event types are used.
     * @param id - Webhook identifier.
     * @param targetUrl - Webhook target URL.
     * @returns A contract webhook definition.
     */
    build(id: WebhookId, targetUrl: WebhookTargetUrl): WebhookDefinition {
        if (!targetUrl.value) {
            throw new Error(`Webhook '${id.value}' has an empty target URL.`);
        }

        const selectedEventTypes = this._eventTypes.size > 0 ? [...this._eventTypes] : this._registeredEventTypes.all;
        const eventTypes = selectedEventTypes.map(type => {
            const metadata = getEventTypeFor(type);
            if (metadata.id.value === '00000000-0000-0000-0000-000000000000') {
                throw new Error(`Event type '${type.name}' has an invalid or uninitialized event type id.`);
            }
            return {
                Id: metadata.id.value,
                Generation: metadata.generation.value,
                Tombstone: false
            };
        });

        return {
            EventSequenceId: this._eventSequenceId,
            Identifier: id.value,
            EventTypes: eventTypes,
            Target: {
                Url: targetUrl.value,
                Authorization: this._authorization,
                Headers: Object.fromEntries(this._headers),
                ManagedIdentity: undefined
            },
            IsReplayable: this._isReplayable,
            IsActive: this._isActive,
            IsNotReplayable: !this._isReplayable,
            IsInactive: !this._isActive,
            GenerationDelivery: EventGenerationDelivery.Compatibility,
            Signing: this._signing
        };
    }
}
