// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import { eventType } from '../../../events/index.js';
import type { IEventStore } from '../../../IEventStore.js';
import type { CapturedEvent } from '../../ICaptures.js';

chai.should();

// Runs against a real Chronicle kernel that knows the `response` and `paging` settings of an API capture. The kernel must
// reach this process over HTTP, as in the external service specs.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;
const receiverHost = process.env.CHRONICLE_INTEGRATION_WEBHOOK_HOST ?? 'host.docker.internal';

@eventType()
class TicketOpened {
    @field(String) title = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [TicketOpened],
    readModels: [], reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

/** Serves three tickets, one per page, in an envelope; the next page is named by a token, sent back as `after`. */
function servePages(): { server: Server; requests: string[] } {
    const requests: string[] = [];
    const pages = new Map<string, { items: { id: string; title: string }[]; next: string | null }>([
        ['', { items: [{ id: 't1', title: 'First' }], next: 'p2' }],
        ['p2', { items: [{ id: 't2', title: 'Second' }], next: 'p3' }],
        ['p3', { items: [{ id: 't3', title: 'Third' }], next: null }]
    ]);
    const server = createServer((request, response) => {
        requests.push(request.url ?? '');
        const page = pages.get(new URL(request.url ?? '/', 'http://x').searchParams.get('after') ?? '');
        response.statusCode = page ? 200 : 404;
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify(page ? { data: { items: page.items }, meta: { cursor: page.next } } : {}));
    });
    return { server, requests };
}

async function waitFor(accept: () => Promise<boolean>, timeoutMs = 60_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!(await accept())) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for the capture to append the events of every page.');
        await new Promise(resolve => setTimeout(resolve, 500));
    }
}

describe.skipIf(!enabled)('when a capture follows pages against a kernel', () => {
    const storeName = `Paging${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const captureId = randomUUID();
    const { server, requests } = servePages();
    let client: ChronicleClient;
    let store: IEventStore;
    let events: CapturedEvent[] = [];
    let validation: readonly { message: string }[];
    let withoutApi: readonly { message: string }[];

    beforeAll(async () => {
        await new Promise<void>(resolve => server.listen(0, '0.0.0.0', () => resolve()));
        const baseUrl = `http://${receiverHost}:${(server.address() as AddressInfo).port}`;
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts,
            externalServices: [{ name: 'TicketsApi', configure: builder => builder.http(baseUrl) }]
        }));
        store = await client.getEventStore(storeName);

        const declaration = [
            'capture TicketCapture',
            '  source api',
            '    api TicketsApi',
            '    route /tickets',
            '    poll 1h',
            '    response data.items',
            '    paging token meta.cursor as after',
            '    pages 5',
            '  key id',
            '  append TicketOpened',
            '    when added',
            '    title = $.title'
        ].join('\n');

        // A page limit needs paging, so the kernel refuses it without; this is the kernel's validation of the new settings.
        withoutApi = await store.captures!.validate(declaration.replace('    paging token meta.cursor as after\n', ''));
        validation = await store.captures!.validate(declaration);
        const result = await store.captures!.register(captureId, declaration);
        if (!result.isSuccess) throw new Error(result.messages.map(_ => _.message).join('; '));

        await waitFor(async () => (events = await store.captures!.capturedEvents('TicketCapture')).length >= 3);
    });

    afterAll(async () => {
        try {
            await store?.captures?.stop(captureId).catch(() => undefined);
            await store?.captures?.delete(captureId).catch(() => undefined);
        } finally {
            await new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); });
            client?.dispose();
        }
    });

    it('should accept the declaration', () => validation.length.should.equal(0));
    it('should refuse a page limit without paging', () => withoutApi.length.should.be.greaterThan(0));
    it('should append an event for the item of every page', () => events.map(_ => JSON.parse(_.content).title as string).sort().should.deep.equal(['First', 'Second', 'Third']));
    it('should send the token of the previous page as the parameter', () => {
        requests.some(_ => _.includes('after=p2')).should.be.true;
        requests.some(_ => _.includes('after=p3')).should.be.true;
    });
});
