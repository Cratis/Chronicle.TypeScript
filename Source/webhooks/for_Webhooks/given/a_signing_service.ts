// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type {
    CommandResult,
    GetWebhookSigningKeysRequest,
    QueryResultIEnumerableWebhookSigningPublicKeyResponse,
    RotateWebhookSigningKeyRequest
} from '@cratis/chronicle.contracts';
import { type Mock, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IEventTypes } from '../../../events/IEventTypes.js';
import { Webhooks } from '../../Webhooks.js';

export class a_signing_service {
    readonly getWebhookSigningKeys: Mock<(request: GetWebhookSigningKeysRequest) => Promise<QueryResultIEnumerableWebhookSigningPublicKeyResponse>> = vi.fn();
    readonly rotateWebhookSigningKey: Mock<(request: RotateWebhookSigningKeyRequest) => Promise<CommandResult>> = vi.fn();
    readonly webhooks: Webhooks;

    constructor() {
        const connection = {
            webhooks: {
                getWebhookSigningKeys: this.getWebhookSigningKeys,
                rotateWebhookSigningKey: this.rotateWebhookSigningKey
            }
        } as unknown as ChronicleConnection;
        this.webhooks = new Webhooks('store', connection, { all: [] } as unknown as IEventTypes, {} as IClientArtifactsProvider);
    }
}
