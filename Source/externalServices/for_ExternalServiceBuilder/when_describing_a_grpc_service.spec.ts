// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GrpcSchemaSource } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { ExternalServiceBuilder } from '../ExternalServiceBuilder.js';

describe('describing a gRPC external service', () => {
    it('sends no schema by default, so the kernel uses reflection', () => {
        const definition = new ExternalServiceBuilder().grpc('https://spectrum.example.com').build('spectrum', 'Spectrum');

        expect(definition.Endpoint?.Schema).toBeUndefined();
    });

    it('sends a descriptor set as the schema', () => {
        const definition = new ExternalServiceBuilder()
            .grpc('https://spectrum.example.com')
            .withGrpcDescriptorSet(new Uint8Array([10, 20, 30]))
            .build('spectrum', 'Spectrum');

        expect(definition.Endpoint?.Schema?.Source).toBe(GrpcSchemaSource.Descriptor);
        expect(Array.from(definition.Endpoint?.Schema?.FileDescriptorSet ?? [])).toEqual([10, 20, 30]);
    });

    it('copies the descriptor set, so a later change by the caller does not reach it', () => {
        const set = new Uint8Array([1, 2, 3]);
        const builder = new ExternalServiceBuilder().grpc('https://spectrum.example.com').withGrpcDescriptorSet(set);
        set[0] = 99;

        expect(Array.from(builder.build('spectrum', 'Spectrum').Endpoint?.Schema?.FileDescriptorSet ?? [])).toEqual([1, 2, 3]);
    });

    it('goes back to reflection', () => {
        const definition = new ExternalServiceBuilder()
            .grpc('https://spectrum.example.com')
            .withGrpcDescriptorSet(new Uint8Array([1]))
            .withGrpcReflection()
            .build('spectrum', 'Spectrum');

        expect(definition.Endpoint?.Schema).toBeUndefined();
    });

    it('reads a descriptor set from a file', () => {
        const directory = mkdtempSync(join(tmpdir(), 'chronicle-'));
        try {
            const path = join(directory, 'spectrum.desc');
            writeFileSync(path, new Uint8Array([7, 8, 9]));

            const definition = new ExternalServiceBuilder().grpc('https://spectrum.example.com').withGrpcDescriptorSetFile(path).build('spectrum', 'Spectrum');

            expect(Array.from(definition.Endpoint?.Schema?.FileDescriptorSet ?? [])).toEqual([7, 8, 9]);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });

    it('refuses an empty descriptor set', () => {
        expect(() => new ExternalServiceBuilder().grpc('https://spectrum.example.com').withGrpcDescriptorSet(new Uint8Array())).toThrow();
    });

    it('refuses a descriptor set on an endpoint that is not gRPC, naming the service', () => {
        const builder = new ExternalServiceBuilder().http('https://api.example.com').withGrpcDescriptorSet(new Uint8Array([1]));

        expect(() => builder.build('api', 'Api')).toThrow("'Api'");
    });

    it('survives the wire: the schema is in the encoded request', async () => {
        const { AddExternalServicesRequest } = await import('@cratis/chronicle.contracts');
        const definition = new ExternalServiceBuilder().grpc('https://spectrum.example.com').withGrpcDescriptorSet(new Uint8Array([5, 6])).build('spectrum', 'Spectrum');

        const decoded = AddExternalServicesRequest.decode(AddExternalServicesRequest.encode(AddExternalServicesRequest.fromPartial({ EventStore: 'store', ExternalServices: [definition] })).finish());

        expect(Array.from(decoded.ExternalServices[0].Endpoint?.Schema?.FileDescriptorSet ?? [])).toEqual([5, 6]);
    });
});
