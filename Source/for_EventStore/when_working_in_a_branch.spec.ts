// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, chai, describe, it } from 'vitest';
import { EventStore } from '../EventStore.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { IClientArtifactsProvider } from '../artifacts/index.js';
import { BranchesNotSupported } from '../branches/BranchesNotSupported.js';
import { BranchName } from '../branches/BranchName.js';
import { runsInBranch } from '../branches/runsInBranch.js';
import type { ChronicleConnection } from '../connection/index.js';
import { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import type { Reactors } from '../reactors/Reactors.js';
import { reactor } from '../reactors/reactor.js';

chai.should();

@reactor('branch-quote-calculator')
@runsInBranch('Simulation')
class QuoteCalculator {}

@reactor('branch-notifier')
class Notifier {}

const stores: EventStore[] = [];

function storeIn(namespace: string): EventStore {
    const artifacts = {
        eventTypes: [], readModels: [], reactors: [QuoteCalculator, Notifier], reducers: [], seeders: [], constraints: [],
        projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    } as unknown as IClientArtifactsProvider;
    const connection = new Proxy({}, { get: (_target, property) => property === 'logger' ? undefined : {} }) as ChronicleConnection;
    const store = new EventStore(new EventStoreName('store'), new EventStoreNamespaceName(namespace), connection, new ConnectionLifecycle(), 'sink', artifacts);
    stores.push(store);
    return store;
}

const admits = (store: EventStore, type: Function) => (store.reactors as Reactors).admits(type as never);

afterEach(() => stores.splice(0).forEach(store => store.disposeObservations()));

describe('when working in production', () => {
    it('should run every reactor', () => {
        const store = storeIn('Default');
        [admits(store, QuoteCalculator), admits(store, Notifier)].should.deep.equal([true, true]);
    });
});

describe('when working in a rehearsal', () => {
    it('should run every reactor', () => {
        const store = storeIn('Default~staging');
        [admits(store, QuoteCalculator), admits(store, Notifier)].should.deep.equal([true, true]);
    });
});

describe('when working in a branch that was not opened by name', () => {
    it('should run no reactor', () => {
        const store = storeIn('Default~main~abcdefghij');
        [admits(store, QuoteCalculator), admits(store, Notifier)].should.deep.equal([false, false]);
    });
});

describe('when working in a branch opened by name', () => {
    it('should run only the reactors that opted in for the name', () => {
        const store = storeIn('Default~main~abcdefghij');
        store.runInBranch(new BranchName('Simulation'));
        [admits(store, QuoteCalculator), admits(store, Notifier)].should.deep.equal([true, false]);
    });

    it('should not run reactors that opted in for another name', () => {
        const store = storeIn('Default~main~abcdefghij');
        store.runInBranch(new BranchName('Forecast'));
        admits(store, QuoteCalculator).should.be.false;
    });
});

describe('when opening a rehearsal from an event store no client created', () => {
    it('should refuse', async () => {
        const error = await storeIn('Default').branches.forRehearsal('Staging').catch((caught: unknown) => caught);
        error!.should.be.instanceOf(BranchesNotSupported);
    });
});
