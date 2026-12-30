// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { SecretScope as WireScope } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { ChronicleCallFailed } from '../../connection/callResults.js';
import { Secrets } from '../Secrets.js';

const authorized = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], AuthorizationFailureReason: '' };

function createSecrets() {
    const client = {
        setSecret: vi.fn().mockResolvedValue(authorized),
        removeSecret: vi.fn().mockResolvedValue({ ...authorized, Response: true }),
        setGlobalSecret: vi.fn().mockResolvedValue(authorized),
        removeGlobalSecret: vi.fn().mockResolvedValue({ ...authorized, Response: false }),
        allSecrets: vi.fn().mockResolvedValue({
            ...authorized,
            Data: [
                { Name: 'a', Scope: WireScope.Global, EventStore: '', Namespace: '', Modified: { Value: '2026-01-01T00:00:00Z' }, Id: 'x' },
                { Name: 'b', Scope: WireScope.EventStore, EventStore: 'my-store', Namespace: '', Modified: undefined, Id: 'y' },
                { Name: 'c', Scope: WireScope.Namespace, EventStore: 'my-store', Namespace: 'tenant-1', Modified: undefined, Id: 'z' }
            ]
        })
    };
    const connection = { secrets: client } as unknown as ChronicleConnection;
    return { secrets: new Secrets('my-store', 'tenant-1', connection), client };
}

describe('managing secrets', () => {
    it('sets an event store secret by default, with no namespace', async () => {
        const { secrets, client } = createSecrets();

        await secrets.set('orders-api-key', 'v');

        expect(client.setSecret).toHaveBeenCalledWith({ EventStore: 'my-store', Namespace: '', Name: 'orders-api-key', Value: 'v' });
    });

    it('sets a namespace secret in the namespace of the client', async () => {
        const { secrets, client } = createSecrets();

        await secrets.set('orders-api-key', 'v', 'namespace');

        expect(client.setSecret).toHaveBeenCalledWith({ EventStore: 'my-store', Namespace: 'tenant-1', Name: 'orders-api-key', Value: 'v' });
    });

    it('sets a global secret through the global command', async () => {
        const { secrets, client } = createSecrets();

        await secrets.set('shared', 'v', 'global');

        expect(client.setGlobalSecret).toHaveBeenCalledWith({ Name: 'shared', Value: 'v' });
        expect(client.setSecret).not.toHaveBeenCalled();
    });

    it('removes by scope and says whether the secret existed', async () => {
        const { secrets, client } = createSecrets();

        expect(await secrets.remove('a', 'namespace')).toBe(true);
        expect(client.removeSecret).toHaveBeenCalledWith({ EventStore: 'my-store', Namespace: 'tenant-1', Name: 'a' });
        expect(await secrets.remove('a', 'global')).toBe(false);
        expect(client.removeGlobalSecret).toHaveBeenCalledWith({ Name: 'a' });
    });

    it('lists names and scopes only', async () => {
        const { secrets } = createSecrets();

        const all = await secrets.list();

        expect(all).toEqual([
            { name: 'a', scope: 'global', namespace: '', modified: '2026-01-01T00:00:00Z' },
            { name: 'b', scope: 'eventStore', namespace: '', modified: '' },
            { name: 'c', scope: 'namespace', namespace: 'tenant-1', modified: '' }
        ]);
    });

    it('does not repeat the value when the kernel refuses it', async () => {
        const { secrets, client } = createSecrets();
        client.setSecret.mockResolvedValue({ ...authorized, ValidationResults: [{ Message: 'The secret name is invalid.', Members: [] }] });

        const failure = await secrets.set('bad name!', 'super-secret-value').catch(error => error as Error);

        expect(failure).toBeInstanceOf(ChronicleCallFailed);
        expect((failure as Error).message).not.toContain('super-secret-value');
    });
});
