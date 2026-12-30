// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { SecretScope as WireScope, type SecretInformationResponse } from '@cratis/chronicle.contracts';
import { ChronicleConnection } from '../connection/index.js';
import { ensureCommandResponse, ensureCommandSuccess, ensureQuerySuccess } from '../connection/callResults.js';
import type { ISecrets } from './ISecrets.js';
import type { SecretDescription } from './SecretDescription.js';
import type { SecretScope } from './SecretScope.js';

/**
 * Implements {@link ISecrets}.
 */
export class Secrets implements ISecrets {
    /**
     * Creates a new {@link Secrets} instance.
     * @param _eventStore - Event store name.
     * @param _namespace - The namespace of the client, which a `'namespace'` scoped secret belongs to.
     * @param _connection - Chronicle connection.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection
    ) {}

    /** @inheritdoc */
    async set(name: string, value: string, scope: SecretScope = 'eventStore'): Promise<void> {
        if (scope === 'global') {
            ensureCommandSuccess('set global secret', await this._connection.secrets.setGlobalSecret({ Name: name, Value: value }));
            return;
        }

        ensureCommandSuccess('set secret', await this._connection.secrets.setSecret({
            EventStore: this._eventStore,
            Namespace: this.namespaceOf(scope),
            Name: name,
            Value: value
        }));
    }

    /** @inheritdoc */
    async remove(name: string, scope: SecretScope = 'eventStore'): Promise<boolean> {
        if (scope === 'global') {
            return ensureCommandResponse('remove global secret', await this._connection.secrets.removeGlobalSecret({ Name: name }));
        }

        return ensureCommandResponse('remove secret', await this._connection.secrets.removeSecret({
            EventStore: this._eventStore,
            Namespace: this.namespaceOf(scope),
            Name: name
        }));
    }

    /** @inheritdoc */
    async list(): Promise<SecretDescription[]> {
        const response = await this._connection.secrets.allSecrets({ EventStore: this._eventStore });
        return (ensureQuerySuccess('list secrets', response) ?? []).map(toDescription);
    }

    private namespaceOf(scope: SecretScope): string {
        return scope === 'namespace' ? this._namespace : '';
    }
}

function toDescription(secret: SecretInformationResponse): SecretDescription {
    return {
        name: secret.Name,
        scope: toScope(secret.Scope),
        namespace: secret.Namespace ?? '',
        modified: secret.Modified?.Value ?? ''
    };
}

function toScope(scope: WireScope): SecretScope {
    switch (scope) {
        case WireScope.Global: return 'global';
        case WireScope.Namespace: return 'namespace';
        default: return 'eventStore';
    }
}
