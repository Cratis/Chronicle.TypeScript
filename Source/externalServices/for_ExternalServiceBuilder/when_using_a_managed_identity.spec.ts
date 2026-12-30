// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ExternalServiceBuilder } from '../ExternalServiceBuilder.js';

describe('authorizing an external service with a managed identity', () => {
    it('sends the scope with no client id for the system-assigned identity', () => {
        const http = new ExternalServiceBuilder().http('https://orders.example.com').withManagedIdentity('api://orders/.default').build('orders', 'orders').Endpoint?.Http;

        expect(http?.ManagedIdentity).toEqual({ ClientId: '', Scope: 'api://orders/.default' });
        expect(http?.Authorization).toBeUndefined();
    });

    it('sends the client id of a user-assigned identity', () => {
        const http = new ExternalServiceBuilder().http('https://orders.example.com').withManagedIdentity('api://orders/.default', 'client-1').build('orders', 'orders').Endpoint?.Http;

        expect(http?.ManagedIdentity?.ClientId).toBe('client-1');
    });

    it('replaces an authorization given before it', () => {
        const http = new ExternalServiceBuilder().http('https://orders.example.com').withBearerToken('t').withManagedIdentity('s').build('orders', 'orders').Endpoint?.Http;

        expect(http?.Authorization).toBeUndefined();
        expect(http?.ManagedIdentity?.Scope).toBe('s');
    });

    it('is replaced by an authorization given after it', () => {
        const http = new ExternalServiceBuilder().http('https://orders.example.com').withManagedIdentity('s').withBasicAuth('u', 'p').build('orders', 'orders').Endpoint?.Http;

        expect(http?.ManagedIdentity).toBeUndefined();
        expect(http?.Authorization?.Value0?.Username).toBe('u');
    });

    it('applies to a gRPC endpoint', () => {
        const http = new ExternalServiceBuilder().grpc('https://spectrum.example.com').withManagedIdentity('s').build('spectrum', 'spectrum').Endpoint?.Http;

        expect(http?.ManagedIdentity?.Scope).toBe('s');
    });

    it('refuses an empty scope', () => {
        expect(() => new ExternalServiceBuilder().http('https://orders.example.com').withManagedIdentity(' ')).toThrow(/scope/);
    });

    it('refuses a database endpoint', () => {
        const builder = new ExternalServiceBuilder().postgreSql('h', 'd', 'u', 'p').withManagedIdentity('s');

        expect(() => builder.build('db', 'db')).toThrow(/managed identity/);
    });
});
