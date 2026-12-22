// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import { ClientError, Status } from 'nice-grpc-common';
import type { ChronicleConnection } from '../../connection/index.js';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import { eventType } from '../../events/eventTypeDecorator.js';
import { tag } from '../../events/tagDecorator.js';
import { eventSource, eventStream, EventSources } from '../../eventSources/index.js';
import { EventStreamDoesNotBelongToEventSource } from '../../eventSources/EventStreamDoesNotBelongToEventSource.js';
import { EventSeeding } from '../EventSeeding.js';
import { EventSeedingFieldNotSupported } from '../EventSeedingFieldNotSupported.js';
import { EventSeedingRoutingNotSupported } from '../EventSeedingRoutingNotSupported.js';

chai.should();

@eventType('account-opened')
@tag('accounts')
class AccountOpened { constructor(readonly name = 'Jane') {} }

@eventSource()
@eventStream('Transactions')
class AccountEventSource {}

const success = { IsSuccess: true, ValidationResults: [], ExceptionMessages: [] };

async function create(getSeedingSupport = vi.fn().mockResolvedValue({ ...success, IsAuthorized: true, Data: { RoutingSupported: true } })) {
    const seedEvents = vi.fn().mockResolvedValue(success);
    const connection = { eventSeeding: { seedEvents, getSeedingSupport } } as unknown as ChronicleConnection;
    const artifacts = { seeders: [], eventSources: [AccountEventSource] } as unknown as IClientArtifactsProvider;
    const eventSources = new EventSources('store', connection, artifacts);
    await eventSources.discover();
    return { seeding: new EventSeeding('store', connection, artifacts, eventSources), seedEvents, getSeedingSupport };
}

const entriesOf = (request: { GlobalByEventSource: { Entries: object[] }[] }) => request.GlobalByEventSource.flatMap(group => group.Entries);

describe('when seeding without routing', () => {
    let context: Awaited<ReturnType<typeof create>>;
    beforeEach(async () => {
        context = await create();
        context.seeding.for('account-1', [new AccountOpened()]);
        await context.seeding.register();
    });
    it('should send the default routing', () => entriesOf(context.seedEvents.mock.calls[0][0]).should.deep.equal([{
        EventSourceId: 'account-1',
        EventTypeId: 'account-opened',
        Content: '{"name":"Jane"}',
        Tags: ['accounts'],
        EventSourceType: 'Default',
        EventStreamType: 'All',
        EventStreamId: 'Default'
    }]));
    it('should not ask the kernel for routing support', () => context.getSeedingSupport.mock.calls.length.should.equal(0));
});

describe('when seeding with the legacy addScoped method', () => {
    it('should seed the event in the requested namespace', async () => {
        const { seeding, seedEvents } = await create();
        seeding.addScoped('account-1', [new AccountOpened()], 'tenant-a');
        await seeding.register();
        const namespaces = seedEvents.mock.calls[0][0].NamespacedEntries;
        namespaces.map(({ Namespace, ByEventSource }: { Namespace: string; ByEventSource: { EventSourceId: string }[] }) => ({
            namespace: Namespace,
            eventSourceIds: ByEventSource.map(group => group.EventSourceId)
        })).should.deep.equal([{ namespace: 'tenant-a', eventSourceIds: ['account-1'] }]);
    });
});

describe('when seeding a stream for an event source id', () => {
    let context: Awaited<ReturnType<typeof create>>;
    beforeEach(async () => {
        context = await create();
        context.seeding.forNamespace('tenant-a').forEventSource('account-1', [new AccountOpened()], { eventStreamType: 'Transactions', eventStreamId: '2024', eventSourceType: 'Account' });
        await context.seeding.register();
    });
    it('should send the routing of the namespaced entry', () => {
        const entry = context.seedEvents.mock.calls[0][0].NamespacedEntries[0].ByEventSource[0].Entries[0];
        entry.should.include({ EventSourceType: 'Account', EventStreamType: 'Transactions', EventStreamId: '2024' });
    });
});

describe('when seeding events that name their event source definition', () => {
    let context: Awaited<ReturnType<typeof create>>;
    beforeEach(async () => {
        context = await create();
        context.seeding.forEvents([{ eventSourceId: 'account-1', event: new AccountOpened(), eventSource: AccountEventSource, eventStream: 'Transactions', eventStreamId: 'current', tags: ['vip', 'accounts'] }]);
        await context.seeding.register();
    });
    it('should route through the definition and merge the tags', () => entriesOf(context.seedEvents.mock.calls[0][0])[0].should.include({
        EventSourceType: 'Account',
        EventStreamType: 'Transactions',
        EventStreamId: 'current'
    }));
    it('should merge static and event tags once', () => entriesOf(context.seedEvents.mock.calls[0][0])[0].should.have.property('Tags').that.deep.equals(['accounts', 'vip']));
});

describe('when seeding an event with a stream its event source does not declare', () => {
    it('should refuse it', async () => {
        const { seeding } = await create();
        (() => seeding.forEvents([{ eventSourceId: 'account-1', event: new AccountOpened(), eventSource: AccountEventSource, eventStream: 'Unknown' }]))
            .should.throw(EventStreamDoesNotBelongToEventSource);
    });
});

describe('when seeding an event with a field seed data cannot carry', () => {
    it('should refuse it without keeping any event of the batch', async () => {
        const { seeding, seedEvents } = await create();
        (() => seeding.forEvents([
            { eventSourceId: 'account-1', event: new AccountOpened() },
            { eventSourceId: 'account-2', event: new AccountOpened(), occurred: new Date() }
        ])).should.throw(EventSeedingFieldNotSupported, 'occurred');
        await seeding.register();
        seedEvents.mock.calls.length.should.equal(0);
    });
});

describe('when seeding with routing against a kernel without routing support', () => {
    const kernels = {
        'that answers routing is not supported': vi.fn().mockResolvedValue({ ...success, IsAuthorized: true, Data: { RoutingSupported: false } }),
        'that does not serve the support query': vi.fn().mockRejectedValue(new ClientError('/Seeding/GetSeedingSupport', Status.UNIMPLEMENTED, 'unimplemented'))
    };
    for (const [kernel, getSeedingSupport] of Object.entries(kernels)) {
        it(`should refuse it and seed nothing for a kernel ${kernel}`, async () => {
            const { seeding, seedEvents } = await create(getSeedingSupport);
            seeding.for('account-1', [new AccountOpened()], { eventStreamType: 'Transactions', eventStreamId: 'current' });
            let error: unknown;
            await seeding.register().catch(e => error = e);
            (error as Error).should.be.instanceOf(EventSeedingRoutingNotSupported);
            seedEvents.mock.calls.length.should.equal(0);
        });
    }
});
