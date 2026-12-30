// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * The host name the kernel container uses to reach this process (see the webhook receiver); override with
 * CHRONICLE_INTEGRATION_WEBHOOK_HOST when the kernel reaches this process differently.
 */
const receiverHost = process.env.CHRONICLE_INTEGRATION_WEBHOOK_HOST ?? 'host.docker.internal';

/** A request the external service received. */
export interface ReceivedServiceRequest {
    readonly method: string;
    readonly path: string;
    readonly headers: IncomingHttpHeaders;
    readonly body: string;
}

/**
 * An in-memory external HTTP service: `PUT` or `POST /customers/{key}` stores the body, `GET` reads it back (404 when absent)
 * and `DELETE` removes it. Every request is recorded.
 */
export class ExternalServiceReceiver {
    private readonly _requests: ReceivedServiceRequest[] = [];
    private readonly _instances = new Map<string, string>();
    private _server: Server | undefined;
    private _port = 0;

    /** Gets the requests received so far, in arrival order. */
    get requests(): ReadonlyArray<ReceivedServiceRequest> {
        return this._requests;
    }

    /** Gets the instances the service currently stores, by key. */
    get instances(): ReadonlyMap<string, string> {
        return this._instances;
    }

    /** Gets the URL the kernel reaches the service on. */
    get baseUrl(): string {
        return `http://${receiverHost}:${this._port}`;
    }

    /** Starts listening on all interfaces on a free port. */
    async start(): Promise<void> {
        const server = createServer((request, response) => {
            const chunks: Buffer[] = [];
            request.on('data', (chunk: Buffer) => chunks.push(chunk));
            request.on('end', () => {
                const body = Buffer.concat(chunks).toString('utf8');
                const path = request.url ?? '';
                this._requests.push({ method: request.method ?? '', path, headers: request.headers, body });
                const key = decodeURIComponent(path.split('?')[0].split('/').pop() ?? '');

                if (request.method === 'PUT' || request.method === 'POST') {
                    this._instances.set(key, body);
                    response.statusCode = 200;
                    response.setHeader('content-type', 'application/json');
                    response.end(body);
                } else if (request.method === 'DELETE') {
                    this._instances.delete(key);
                    response.statusCode = 204;
                    response.end();
                } else if (request.method === 'GET' && this._instances.has(key)) {
                    response.statusCode = 200;
                    response.setHeader('content-type', 'application/json');
                    response.end(this._instances.get(key));
                } else {
                    response.statusCode = 404;
                    response.end();
                }
            });
        });
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '0.0.0.0', () => resolve());
        });
        this._server = server;
        this._port = (server.address() as AddressInfo).port;
    }

    /**
     * Gets the requests with a method received so far.
     * @param method - The HTTP method.
     * @returns The matching requests.
     */
    requestsWith(method: string): ReadonlyArray<ReceivedServiceRequest> {
        return this._requests.filter(_ => _.method === method);
    }

    /**
     * Waits until a condition on the requests holds.
     * @param accept - Whether the requests are what is waited for.
     * @param timeoutMs - How long to wait before failing.
     */
    async waitFor(accept: (requests: ReadonlyArray<ReceivedServiceRequest>) => boolean, timeoutMs = 30_000): Promise<void> {
        const deadline = Date.now() + timeoutMs;
        while (!accept(this._requests)) {
            if (Date.now() > deadline) {
                throw new Error(`Timed out waiting for the external service; received ${JSON.stringify(this._requests.map(_ => `${_.method} ${_.path}`))}. ` +
                    `Is ${receiverHost} reachable from the kernel?`);
            }
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }

    /** Stops listening. */
    async stop(): Promise<void> {
        const server = this._server;
        if (!server) return;
        this._server = undefined;
        server.closeAllConnections();
        await new Promise<void>(resolve => server.close(() => resolve()));
    }
}
