// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AddExternalServicesRequest, ExternalServiceOperationIdempotency, ExternalServiceOperationRole } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { ExternalServiceBuilder } from '../ExternalServiceBuilder.js';

function operations(configure: (builder: ExternalServiceBuilder) => void) {
    const builder = new ExternalServiceBuilder().http('https://customers.example.com').allowWrites();
    configure(builder);
    return builder.build('customers', 'Customers').Endpoint!.Writes!.Operations;
}

describe('declaring HTTP operations per verb', () => {
    const all = operations(builder => builder
        .httpPutUpsert('PutUpsert', '/a/{key}')
        .httpPostUpsert('PostUpsert', '/b/{key}')
        .httpPatchUpsert('PatchUpsert', '/c/{key}')
        .httpDeleteRemove('DeleteRemove', '/d/{key}')
        .httpPostRemove('PostRemove', '/e/{key}')
        .httpGetRead('GetRead', '/f/{key}')
        .httpPostRead('PostRead', '/g/{key}'));

    it.each([
        ['PutUpsert', 'PUT', ExternalServiceOperationRole.Upsert],
        ['PostUpsert', 'POST', ExternalServiceOperationRole.Upsert],
        ['PatchUpsert', 'PATCH', ExternalServiceOperationRole.Upsert],
        ['DeleteRemove', 'DELETE', ExternalServiceOperationRole.Remove],
        ['PostRemove', 'POST', ExternalServiceOperationRole.Remove],
        ['GetRead', 'GET', ExternalServiceOperationRole.Read],
        ['PostRead', 'POST', ExternalServiceOperationRole.Read]
    ])('declares %s with the verb %s and its role', (name, method, role) => {
        expect(all[name].Method).toBe(method);
        expect(all[name].Role).toBe(role);
    });

    it('leaves idempotency to the verb unless stated', () => {
        for (const operation of Object.values(all)) expect(operation.Idempotency).toBe(ExternalServiceOperationIdempotency.Unspecified);
    });

    it('configures the operation as the generic method does', () => {
        const configured = operations(builder => builder.httpPutUpsert('Put', '/a/{key}', operation => operation.withHeader('x-reason', 'sync').withoutBody()));

        expect(configured.Put.Headers).toEqual({ 'x-reason': 'sync' });
    });

    it('still refuses a route without the key placeholder', () => {
        expect(() => new ExternalServiceBuilder().http('https://x').httpPutUpsert('Put', '/a').build('c', 'C')).toThrow("must contain '{key}'");
    });
});

describe('stating the idempotency of an HTTP operation', () => {
    const stated = operations(builder => builder
        .httpPostUpsert('PostIdempotent', '/a/{key}', operation => operation.idempotent())
        .httpPutUpsert('PutNotIdempotent', '/b/{key}', operation => operation.notIdempotent())
        .httpPostUpsert('Restated', '/c/{key}', operation => operation.idempotent().notIdempotent()));

    it('states an operation idempotent', () => expect(stated.PostIdempotent.Idempotency).toBe(ExternalServiceOperationIdempotency.Idempotent));
    it('states an operation not idempotent', () => expect(stated.PutNotIdempotent.Idempotency).toBe(ExternalServiceOperationIdempotency.NotIdempotent));
    it('keeps the last statement', () => expect(stated.Restated.Idempotency).toBe(ExternalServiceOperationIdempotency.NotIdempotent));
    it('keeps the verb it overrides', () => expect(stated.PostIdempotent.Method).toBe('POST'));

    it('states it on the generic methods too', () => {
        const generic = operations(builder => builder.httpUpsert('P', 'POST', '/a/{key}', operation => operation.idempotent()));

        expect(generic.P.Idempotency).toBe(ExternalServiceOperationIdempotency.Idempotent);
    });

    it('survives the wire', () => {
        const definition = new ExternalServiceBuilder().http('https://x').allowWrites()
            .httpPostUpsert('Post', '/a/{key}', operation => operation.idempotent())
            .httpPutUpsert('Put', '/b/{key}', operation => operation.notIdempotent())
            .build('c', 'C');
        const decoded = AddExternalServicesRequest.decode(AddExternalServicesRequest.encode(AddExternalServicesRequest.fromPartial({ ExternalServices: [definition] })).finish());
        const decodedOperations = decoded.ExternalServices[0].Endpoint?.Writes?.Operations;

        expect(decodedOperations?.Post.Idempotency).toBe(ExternalServiceOperationIdempotency.Idempotent);
        expect(decodedOperations?.Put.Idempotency).toBe(ExternalServiceOperationIdempotency.NotIdempotent);
    });
});

describe('stating the idempotency of a gRPC write', () => {
    function grpc(configure: (builder: ExternalServiceBuilder) => void) {
        const builder = new ExternalServiceBuilder().grpc('https://x').allowWrites();
        configure(builder);
        return builder.build('c', 'C').Endpoint!.Writes!.Operations;
    }

    const stated = grpc(builder => builder
        .grpcUpsert('Put', 'a.B/Put', 'id', 'idempotent', 'customer')
        .grpcRemove('Delete', 'a.B/Delete', 'id', 'notIdempotent')
        .grpcRead('Get', 'a.B/Get', 'id'));

    it('states an upsert', () => expect(stated.Put.Idempotency).toBe(ExternalServiceOperationIdempotency.Idempotent));
    it('keeps the body field next to the statement', () => expect(stated.Put.BodyField).toBe('customer'));
    it('states a remove', () => expect(stated.Delete.Idempotency).toBe(ExternalServiceOperationIdempotency.NotIdempotent));
    it('carries nothing for a read', () => expect(stated.Get.Idempotency).toBe(ExternalServiceOperationIdempotency.Unspecified));

    it('states an upsert without a body field', () => {
        const operation = grpc(builder => builder.grpcUpsert('Put', 'a.B/Put', 'id', 'notIdempotent')).Put;

        expect(operation.Idempotency).toBe(ExternalServiceOperationIdempotency.NotIdempotent);
        expect(operation.BodyField).toBe('');
    });

    it('keeps the older overload working, leaving the idempotency unstated', () => {
        const older = grpc(builder => builder.grpcUpsert('Put', 'a.B/Put', 'id', 'customer').grpcRemove('Delete', 'a.B/Delete', 'id'));

        expect(older.Put.Idempotency).toBe(ExternalServiceOperationIdempotency.Unspecified);
        expect(older.Put.BodyField).toBe('customer');
        expect(older.Delete.Idempotency).toBe(ExternalServiceOperationIdempotency.Unspecified);
    });

    it('refuses an idempotency that is neither statement', () => {
        expect(() => new ExternalServiceBuilder().grpc('https://x').grpcRemove('Delete', 'a.B/Delete', 'id', 'maybe' as never)).toThrow(/idempotent/);
    });
});
