// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AddExternalServicesRequest, ExternalServiceOperationBody, ExternalServiceOperationRole } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { ExternalServiceBuilder } from '../ExternalServiceBuilder.js';

function http() {
    return new ExternalServiceBuilder()
        .http('https://customers.example.com')
        .allowWrites()
        .httpUpsert('PutCustomer', 'PUT', '/customers/{key}')
        .httpRemove('DeleteCustomer', 'DELETE', '/customers/{key}', operation => operation.withHeader('x-reason', 'sync').withoutBody())
        .httpRead('GetCustomer', 'GET', '/customers/{key}');
}

function grpc() {
    return new ExternalServiceBuilder()
        .grpc('https://customers.example.com')
        .allowWrites()
        .grpcUpsert('Put', 'customers.Customers/Put', 'id', 'idempotent', 'customer')
        .grpcRemove('Delete', 'customers.Customers/Delete', 'id', 'notIdempotent')
        .grpcRead('Get', 'customers.Customers/Get', 'id');
}

describe('declaring write operations on an HTTP external service', () => {
    const writes = http().build('customers', 'Customers').Endpoint?.Writes;

    it('allows writes', () => expect(writes?.AllowWrites).toBe(true));
    it('declares every operation by name', () => expect(Object.keys(writes?.Operations ?? {})).toEqual(['PutCustomer', 'DeleteCustomer', 'GetCustomer']));
    it('gives each operation its role', () => {
        expect(writes?.Operations.PutCustomer.Role).toBe(ExternalServiceOperationRole.Upsert);
        expect(writes?.Operations.DeleteCustomer.Role).toBe(ExternalServiceOperationRole.Remove);
        expect(writes?.Operations.GetCustomer.Role).toBe(ExternalServiceOperationRole.Read);
    });
    it('keeps the verb and the route', () => {
        expect(writes?.Operations.PutCustomer.Method).toBe('PUT');
        expect(writes?.Operations.PutCustomer.Route).toBe('/customers/{key}');
    });
    it('sends the read model as the body by default', () => expect(writes?.Operations.PutCustomer.Body).toBe(ExternalServiceOperationBody.ReadModel));
    it('sends no body when asked', () => expect(writes?.Operations.DeleteCustomer.Body).toBe(ExternalServiceOperationBody.Empty));
    it('keeps the operation headers', () => expect(writes?.Operations.DeleteCustomer.Headers).toEqual({ 'x-reason': 'sync' }));
    it('has no gRPC fields', () => {
        expect(writes?.Operations.PutCustomer.KeyField).toBe('');
        expect(writes?.Operations.PutCustomer.BodyField).toBe('');
    });
    it('survives the wire', () => {
        const definition = http().build('customers', 'Customers');
        const decoded = AddExternalServicesRequest.decode(AddExternalServicesRequest.encode(AddExternalServicesRequest.fromPartial({ ExternalServices: [definition] })).finish());
        const operations = decoded.ExternalServices[0].Endpoint?.Writes?.Operations;

        expect(decoded.ExternalServices[0].Endpoint?.Writes?.AllowWrites).toBe(true);
        expect(operations?.DeleteCustomer.Body).toBe(ExternalServiceOperationBody.Empty);
        expect(operations?.GetCustomer.Route).toBe('/customers/{key}');
    });
});

describe('declaring write operations on a gRPC external service', () => {
    const writes = grpc().build('customers', 'Customers').Endpoint?.Writes;

    it('allows writes', () => expect(writes?.AllowWrites).toBe(true));
    it('gives each operation its role', () => {
        expect(writes?.Operations.Put.Role).toBe(ExternalServiceOperationRole.Upsert);
        expect(writes?.Operations.Delete.Role).toBe(ExternalServiceOperationRole.Remove);
        expect(writes?.Operations.Get.Role).toBe(ExternalServiceOperationRole.Read);
    });
    it('keeps the method, key field and body field', () => {
        expect(writes?.Operations.Put.Method).toBe('customers.Customers/Put');
        expect(writes?.Operations.Put.KeyField).toBe('id');
        expect(writes?.Operations.Put.BodyField).toBe('customer');
    });
    it('sends the read model as the request when no body field is given', () => expect(writes?.Operations.Delete.BodyField).toBe(''));
    it('has no route', () => expect(writes?.Operations.Put.Route).toBe(''));
    it('survives the wire', () => {
        const definition = grpc().build('customers', 'Customers');
        const decoded = AddExternalServicesRequest.decode(AddExternalServicesRequest.encode(AddExternalServicesRequest.fromPartial({ ExternalServices: [definition] })).finish());

        expect(decoded.ExternalServices[0].Endpoint?.Writes?.Operations.Put.BodyField).toBe('customer');
    });
});

describe('declaring no write operations', () => {
    it('sends no write part, so the service stays read-only', () => {
        expect(new ExternalServiceBuilder().http('https://api.example.com').build('api', 'Api').Endpoint?.Writes).toBeUndefined();
    });

    it('sends the permission alone when no operation is declared', () => {
        const writes = new ExternalServiceBuilder().http('https://api.example.com').allowWrites().build('api', 'Api').Endpoint?.Writes;

        expect(writes?.AllowWrites).toBe(true);
        expect(writes?.Operations).toEqual({});
    });

    it('does not allow writes by declaring operations', () => {
        const writes = new ExternalServiceBuilder().http('https://api.example.com').httpRead('Get', 'GET', '/x/{key}').build('api', 'Api').Endpoint?.Writes;

        expect(writes?.AllowWrites).toBe(false);
    });
});

describe('refusing operations that do not suit the endpoint', () => {
    it('refuses an HTTP operation on a gRPC endpoint, naming the service and operation', () => {
        const builder = new ExternalServiceBuilder().grpc('https://x').httpRead('Get', 'GET', '/x/{key}');

        expect(() => builder.build('customers', 'Customers')).toThrow(/'Customers'.*Get.*not an HTTP endpoint/);
    });

    it('refuses a gRPC operation on an HTTP endpoint', () => {
        const builder = new ExternalServiceBuilder().http('https://x').grpcRead('Get', 'a.B/C', 'id');

        expect(() => builder.build('customers', 'Customers')).toThrow(/not a gRPC endpoint/);
    });

    it('refuses an HTTP route without the key placeholder', () => {
        const builder = new ExternalServiceBuilder().http('https://x').httpUpsert('Put', 'PUT', '/customers');

        expect(() => builder.build('customers', 'Customers')).toThrow("must contain '{key}'");
    });

    it.each(['Put', 'a.B', 'a.B/', '/C', 'a.B/C/D'])('refuses the gRPC method "%s"', method => {
        const builder = new ExternalServiceBuilder().grpc('https://x').grpcUpsert('Put', method, 'id', 'idempotent');

        expect(() => builder.build('customers', 'Customers')).toThrow("'package.Service/Method'");
    });

    it('refuses an operation without a name', () => {
        expect(() => new ExternalServiceBuilder().http('https://x').httpRead(' ', 'GET', '/x/{key}')).toThrow();
    });

    it('refuses a gRPC operation without a key field', () => {
        expect(() => new ExternalServiceBuilder().grpc('https://x').grpcRead('Get', 'a.B/C', '')).toThrow();
    });
});
