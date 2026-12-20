// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { ObserveInstancesRequest } from '@cratis/chronicle.contracts';
import { field, type Constructor } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import { pii } from '../../compliance/pii.js';
import type { ChronicleConnection } from '../../connection/index.js';
import { fromEvent } from '../../projections/index.js';
import { passive } from '../../projections/modelBound/passive.js';
import { reducer } from '../../reducers/reducer.js';
import { ReadModels } from '../ReadModels.js';
import { ReadModelCannotBeObserved } from '../ReadModelCannotBeObserved.js';

chai.should();

class Account { id = ''; balance = 0; }
fromEvent(class AccountChanged {})(Account);

class Archived { id = ''; }
fromEvent(class ArchivedChanged {})(Archived);
passive(Archived);

function create(snapshots: string[][], readModelTypes: Constructor[] = [Account, Archived], reducers: Constructor[] = []) {
    let signal: AbortSignal | undefined;
    const observeInstances = vi.fn(async function* (_request: Partial<ObserveInstancesRequest>, options: { signal: AbortSignal }) {
        signal = options.signal;
        for (const instances of snapshots) yield { Instances: instances };
    });
    const artifacts = { readModels: readModelTypes, projections: [], reducers } as unknown as IClientArtifactsProvider;
    const release = vi.fn().mockRejectedValue(new Error('No additional release expected'));
    const connection = { materializedReadModels: { observeInstances }, compliance: { release } } as unknown as ChronicleConnection;
    const readModels = new ReadModels('store', 'tenant', connection, artifacts, 'sink');
    return { readModels, observeInstances, signal: () => signal };
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
    const results: T[] = [];
    for await (const item of iterable) results.push(item);
    return results;
}

describe('when observing the collection of a read model', () => {
    let context: ReturnType<typeof create>;
    let results: Account[][];
    beforeEach(async () => {
        context = create([
            ['{"id":"a","balance":10}', '{"id":"b","balance":0}'],
            ['{"id":"a","balance":0}', '{"id":"b","balance":5}', '{"id":"c","balance":7}']
        ]);
        results = await collect(context.readModels.observe(Account, account => account.balance > 0));
    });
    it('should encode a request for the whole collection of the read model in the namespace', () => {
        const request = ObserveInstancesRequest.fromPartial(context.observeInstances.mock.calls[0][0]);
        const encoded = ObserveInstancesRequest.encode(request).finish();
        ObserveInstancesRequest.decode(encoded).should.include({
            EventStore: 'store',
            Namespace: 'tenant',
            ReadModel: 'Account',
            Page: 0,
            PageSize: 2_147_483_647
        });
    });
    it('should yield each collection with only the matching instances', () => results.map(set => set.map(account => account.id)).should.deep.equal([['a'], ['b', 'c']]));
    it('should deserialize into the read model type', () => results[0][0].should.be.instanceOf(Account));
});

describe('when observing without a filter', () => {
    it('should yield every instance', async () => {
        const { readModels } = create([['{"id":"a"}', '{"id":"b"}']]);
        (await collect(readModels.observe(Account)))[0].should.have.lengthOf(2);
    });
});

describe('when observing compliance values already released by the kernel', () => {
    class ProjectedAccount { id = ''; nickname = ''; }
    class ReducedAccount { id = ''; nickname = ''; }
    class AccountReducer {}
    fromEvent(class AccountRenamed {})(ProjectedAccount);
    reducer('account-reducer', undefined, ReducedAccount)(AccountReducer);
    for (const model of [ProjectedAccount, ReducedAccount]) {
        field(String)(model.prototype, 'nickname');
        pii()(model.prototype, 'nickname');
    }

    it.each([['projection', ProjectedAccount], ['reducer', ReducedAccount]] as const)('should stream the released value for a %s without another release', async (_source, model) => {
        const { readModels } = create([['{"id":"a","nickname":"released"}']], [ProjectedAccount], [AccountReducer]);
        const [[account]] = await collect(readModels.observe(model));
        account.nickname.should.equal('released');
    });
});

describe('when observing a read model that cannot be observed', () => {
    it('should refuse a passive read model before opening a stream', () => {
        const { readModels, observeInstances } = create([]);
        (() => readModels.observe(Archived)).should.throw(ReadModelCannotBeObserved);
        observeInstances.mock.calls.length.should.equal(0);
    });
    it('should refuse an unknown read model before opening a stream', () => {
        const { readModels, observeInstances } = create([]);
        (() => readModels.observe(class Unknown {})).should.throw("Unknown read model 'Unknown'");
        observeInstances.mock.calls.length.should.equal(0);
    });
});

describe('when the caller aborts an observation', () => {
    it('should abort the stream', async () => {
        const controller = new AbortController();
        const context = create([['{"id":"a"}']]);
        const iterator = context.readModels.observe(Account, undefined, { signal: controller.signal })[Symbol.asyncIterator]();
        await iterator.next();
        controller.abort();
        context.signal()!.aborted.should.be.true;
        await iterator.return!();
    });
});
