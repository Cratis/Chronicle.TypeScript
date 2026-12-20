// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { setTimeout } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { createServer, Status, type CallContext, type ServiceImplementation } from 'nice-grpc';
import { ConnectionServiceDefinition, ObserversDefinition, ReadModelsDefinition, ServerDefinition } from '@cratis/chronicle.contracts';
import { ChronicleConnection } from '../../ChronicleConnection.js';

function service<T extends Parameters<ReturnType<typeof createServer>['add']>[0]>(definition: T, handlers: Partial<ServiceImplementation<T>>): ServiceImplementation<T> {
    return { ...Object.fromEntries(Object.keys(definition.methods).map(name => [name, () => { throw new Error('Unexpected RPC'); }])),
        ...handlers } as ServiceImplementation<T>;
}

describe('when applying a default call deadline', () => {
    it('should expire ordinary unary calls but not watches or caller-owned observer waits', async () => {
        const server = createServer();
        const slowCall = async (_request: unknown, { signal }: CallContext) => {
            await setTimeout(250, undefined, { signal });
            return {};
        };
        server.add(ConnectionServiceDefinition, service(ConnectionServiceDefinition, {
            checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [] })
        }));
        server.add(ServerDefinition, service(ServerDefinition, { getVersionInfo: slowCall }));
        server.add(ObserversDefinition, service(ObserversDefinition, { waitForCompletion: slowCall }));
        server.add(ReadModelsDefinition, service(ReadModelsDefinition, {
            async *watch(_request, { signal }) { await setTimeout(250, undefined, { signal }); yield {}; }
        }));
        const port = await server.listen('127.0.0.1:0');
        const connection = new ChronicleConnection({
            connectionString: `chronicle://127.0.0.1:${port}/?disableTls=true`, defaultCallDeadline: 80
        });
        try {
            await connection.connect();
            const next = connection.readModels.watch({})[Symbol.asyncIterator]();
            try {
                const [unary, wait, watch] = await Promise.allSettled([
                    connection.server.getVersionInfo({}), connection.observers.waitForCompletion({}), next.next()
                ]);
                expect(unary).toMatchObject({ status: 'rejected', reason: { code: Status.DEADLINE_EXCEEDED } });
                expect(wait.status).to.equal('fulfilled');
                expect(watch).toMatchObject({ status: 'fulfilled', value: { done: false } });
            } finally { await next.return?.(); }
        } finally {
            connection.dispose();
            await server.shutdown();
        }
    });
});
