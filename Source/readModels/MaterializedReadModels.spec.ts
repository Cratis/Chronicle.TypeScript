// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { GetInstancesRequest, ObserveInstancesRequest } from '@cratis/chronicle.contracts';
import { field } from '@cratis/fundamentals';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../connection/index.js';
import { pii } from '../compliance/pii.js';
import { reducer } from '../reducers/reducer.js';
import { fromEvent } from '../projections/modelBound/fromEvent.js';
import { MaterializedReadModels } from './MaterializedReadModels.js';

// Decorators are applied as plain function calls (rather than `@decorator` syntax) so these
// fixtures don't depend on the test runner's decorator-syntax support.

class SomeEvent { value = ''; }

function createMaterializedReadModels(instancesJson: string[], releaseResponse: Record<string, unknown> = { HasError: false, Payload: '{}' }) {
    const release = vi.fn().mockResolvedValue(releaseResponse);
    const getInstances = vi.fn().mockResolvedValue({ Instances: instancesJson });
    const connection = {
        compliance: { release },
        materializedReadModels: { getInstances }
    } as unknown as ChronicleConnection;

    const readModels = new MaterializedReadModels('test-store', 'test-namespace', connection);
    return { readModels, release };
}

describe('MaterializedReadModels', () => {
    describe('when materialized models have undecorated members', () => {
        class Model { name = ''; count = 0; occurred = new Date(0); }
        const json = JSON.stringify({ name: 'stored', count: 3, occurred: '2024-02-01T00:00:00.000Z' });

        it('should restore members in paged reads', async () => {
            const { readModels } = createMaterializedReadModels([json]);
            const [instance] = await readModels.getInstances(Model);
            expect(instance).toMatchObject({ name: 'stored', count: 3 });
            expect(instance.occurred).toEqual(new Date('2024-02-01T00:00:00.000Z'));
        });

        it('should restore members in observed pages', async () => {
            const connection = { materializedReadModels: { observeInstances: async function* () {
                yield { Instances: [json] };
            } } } as unknown as ChronicleConnection;
            const readModels = new MaterializedReadModels('store', 'tenant', connection);
            const response = await readModels.observeInstances(Model)[Symbol.asyncIterator]().next();
            expect(response.value?.[0].name).toBe('stored');
            expect(response.value?.[0].occurred).toBeInstanceOf(Date);
        });
    });

    describe('when requesting an unlimited page', () => {
        class Model { name = ''; }
        const response = { Instances: ['{"name":"stored"}'] };

        it.each(['reading', 'observing'])('should accept the client request on the wire when %s', async operation => {
            const connection = { materializedReadModels: {
                getInstances: async (request: Partial<GetInstancesRequest>) => {
                    GetInstancesRequest.encode(GetInstancesRequest.fromPartial(request)).finish();
                    return response;
                },
                observeInstances: async function* (request: Partial<ObserveInstancesRequest>) {
                    ObserveInstancesRequest.encode(ObserveInstancesRequest.fromPartial(request)).finish();
                    yield response;
                }
            } } as unknown as ChronicleConnection;
            const readModels = new MaterializedReadModels('store', 'tenant', connection);
            const instances = operation === 'reading'
                ? await readModels.getInstances(Model, 0, 0)
                : (await readModels.observeInstances(Model, 0, 0)[Symbol.asyncIterator]().next()).value;

            expect(instances).toEqual([Object.assign(new Model(), { name: 'stored' })]);
        });
    });

    describe('when requesting a window of instances', () => {
        class Model { position = 0; }
        const stored = Array.from({ length: 30 }, (_, position) => JSON.stringify({ position }));
        const pageOf = (request: { Page?: number; PageSize?: number }) => {
            const start = (request.Page ?? 0) * (request.PageSize ?? 0);
            return { Instances: stored.slice(start, start + (request.PageSize ?? 0)) };
        };
        const connection = { materializedReadModels: {
            getInstances: async (request: Partial<GetInstancesRequest>) => pageOf(request),
            observeInstances: async function* (request: Partial<ObserveInstancesRequest>) { yield pageOf(request); }
        } } as unknown as ChronicleConnection;
        const readModels = new MaterializedReadModels('store', 'tenant', connection);

        it.each([
            ['a page-aligned skip', 10, 10, 10, 20],
            ['a skip that is not a multiple of take', 5, 10, 5, 15],
            ['a skip past the end of the instances', 25, 10, 25, 30],
            ['an unlimited take with a skip', 7, 0, 7, 30],
            ['a negative skip', -3, 10, 0, 10]
        ])('should return exactly the requested instances for %s', async (_case, skip, take, from, to) => {
            const expected = Array.from({ length: to - from }, (_, index) => from + index);
            const read = await readModels.getInstances(Model, skip, take);
            const observed = (await readModels.observeInstances(Model, skip, take)[Symbol.asyncIterator]().next()).value as Model[];

            expect(read.map(instance => instance.position)).toEqual(expected);
            expect(observed.map(instance => instance.position)).toEqual(expected);
        });
    });

    describe('when reading compliance-bearing read models', () => {
        class ProjectedCustomer { id = ''; ssn = ''; }
        field(String)(ProjectedCustomer.prototype, 'id');
        field(String)(ProjectedCustomer.prototype, 'ssn');
        pii()(ProjectedCustomer.prototype, 'ssn');
        fromEvent(SomeEvent)(ProjectedCustomer);

        class ReducedCustomer { id = ''; ssn = ''; }
        field(String)(ReducedCustomer.prototype, 'id');
        field(String)(ReducedCustomer.prototype, 'ssn');
        pii()(ReducedCustomer.prototype, 'ssn');
        class CustomerReducer {}
        reducer('MaterializedCustomerReducer', undefined, ReducedCustomer)(CustomerReducer);

        const json = '{"id":"a","ssn":"released by the kernel"}';

        it.each([['projection', ProjectedCustomer], ['reducer', ReducedCustomer]] as const)(
            'should return the kernel-released values as received without releasing again for a %s', async (_producer, type) => {
                const observed = { materializedReadModels: { observeInstances: async function* () { yield { Instances: [json] }; } } };
                const { readModels, release } = createMaterializedReadModels([json]);
                const observing = new MaterializedReadModels('store', 'tenant', { ...observed, compliance: { release } } as unknown as ChronicleConnection);

                const paged = await readModels.getInstances(type);
                const page = (await observing.observeInstances(type)[Symbol.asyncIterator]().next()).value;

                expect(paged[0].ssn).toBe('released by the kernel');
                expect(page?.[0].ssn).toBe('released by the kernel');
                expect(release).not.toHaveBeenCalled();
            });
    });

    describe('when the requested range does not fit the wire', () => {
        class Model { id = ''; }

        it.each([
            ['take above int32', 0, 2_147_483_648],
            ['skip above int32', 2_147_483_648, 10],
            ['take below int32', 0, -2_147_483_649],
            ['skip below int32', -2_147_483_649, 10],
            ['fractional take', 0, 1.5],
            ['fractional skip', 0.5, 10],
            ['non-finite take', 0, Infinity]
        ])('should refuse a %s without calling the kernel', async (_reason, skip, take) => {
            const getInstances = vi.fn();
            const observeInstances = vi.fn();
            const readModels = new MaterializedReadModels('store', 'tenant',
                { materializedReadModels: { getInstances, observeInstances } } as unknown as ChronicleConnection);

            await expect(readModels.getInstances(Model, skip, take)).rejects.toBeInstanceOf(RangeError);
            await expect(readModels.observeInstances(Model, skip, take)[Symbol.asyncIterator]().next()).rejects.toBeInstanceOf(RangeError);
            expect(getInstances).not.toHaveBeenCalled();
            expect(observeInstances).not.toHaveBeenCalled();
        });

        it('should accept the largest int32 values on the wire', async () => {
            const getInstances = async (request: Partial<GetInstancesRequest>) => {
                GetInstancesRequest.encode(GetInstancesRequest.fromPartial(request)).finish();
                return { Instances: [] };
            };
            const readModels = new MaterializedReadModels('store', 'tenant',
                { materializedReadModels: { getInstances } } as unknown as ChronicleConnection);

            await expect(readModels.getInstances(Model, 2_147_483_647, 2_147_483_647)).resolves.toEqual([]);
        });
    });
});
