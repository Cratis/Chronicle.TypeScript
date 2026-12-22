// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { chai, describe, it } from 'vitest';
import * as chronicle from '../../index.js';

chai.should();

describe('when handling an HTTP request', () => {
    it('should record only the request causation fields', () => {
        const request = new IncomingMessage(new Socket());
        request.url = '/orders/caf%C3%A9%2F123?view=summary';
        request.method = 'POST';
        request.httpVersion = '2.0';
        request.headers = {
            host: 'orders.example.com:8080',
            origin: 'https://example.com',
            referer: 'https://example.com/orders',
            authorization: 'not-for-audit',
            cookie: 'not-for-audit',
            'x-cratis-tenant-id': 'orders'
        };

        const entry = chronicle.withRequestCausation(request, () => chronicle.causationManager.getCurrentChain().at(-1)!, {
            routeTemplate: '/orders/{id}',
            routeValues: { id: '123', optional: null }
        });

        ({ type: entry.type.name, properties: entry.properties }).should.deep.equal({
            type: 'ASP.NET Request',
            properties: {
                route: '/orders/café%2F123',
                method: 'POST',
                host: 'orders.example.com:8080',
                protocol: 'HTTP/2',
                scheme: 'http',
                query: '?view=summary',
                origin: 'https://example.com',
                referer: 'https://example.com/orders',
                routeTemplate: '/orders/{id}',
                'route-value:id': '123',
                'route-value:optional': ''
            }
        });
    });

    [
        { matchedRoute: { routeTemplate: '/orders/{id}', routeValues: { id: '123' } }, expected: { method: 'POST', routeTemplate: '/orders/{id}' } },
        { matchedRoute: { routeValues: { id: '123' } }, expected: { method: 'POST' } },
        { matchedRoute: undefined, expected: { method: 'POST' } }
    ].forEach(({ matchedRoute, expected }) => {
        it(`should record only ${Object.keys(expected).join(' and ')} with reduced details and ${matchedRoute ? Object.keys(matchedRoute).join(' and ') : 'no matched route'}`, () => {
            const request = new IncomingMessage(new Socket());
            request.url = '/orders/123?email=someone';
            request.method = 'POST';
            request.headers = { host: 'orders.example.com', origin: 'https://example.com', referer: 'https://example.com/orders/123' };

            const entry = chronicle.withRequestCausation(
                request,
                () => chronicle.causationManager.getCurrentChain().at(-1)!,
                matchedRoute,
                { causationRequestDetails: 'routeTemplateOnly' }
            );

            entry.properties.should.deep.equal(expected);
        });
    });

    it('should record only the method with reduced details when the route template is not a string', () => {
        const request = new IncomingMessage(new Socket());
        request.url = '/orders/123';
        request.method = 'POST';

        const entry = chronicle.withRequestCausation(
            request,
            () => chronicle.causationManager.getCurrentChain().at(-1)!,
            { routeTemplate: { rawTarget: request.url } as unknown as string },
            { causationRequestDetails: 'routeTemplateOnly' }
        );

        entry.properties.should.deep.equal({ method: 'POST' });
    });

    it('should record the raw path when it contains a malformed escape', () => {
        const request = new IncomingMessage(new Socket());
        request.url = '/orders/caf%C3%A9%zz?view=summary';

        const entry = chronicle.withRequestCausation(request, () => chronicle.causationManager.getCurrentChain().at(-1)!);

        entry.properties.route.should.equal('/orders/caf%C3%A9%zz');
    });

    it('should resolve the namespace without adding causation for a Chronicle internal route', () => {
        const request = new IncomingMessage(new Socket());
        request.url = '/.Cratis/health';
        request.headers = { 'x-cratis-tenant-id': 'orders' };
        const resolveNamespace = chronicle.createHeaderNamespaceResolver();
        const originalChain = chronicle.causationManager.getCurrentChain();

        const result = chronicle.withRequestCausation(request, () => ({
            namespace: resolveNamespace().value,
            chain: chronicle.causationManager.getCurrentChain()
        }));

        result.should.deep.equal({ namespace: 'orders', chain: originalChain });
    });

    it('should keep causation and namespaces separate across overlapping handlers and restore the caller context', async () => {
        const resolveNamespace = chronicle.createHeaderNamespaceResolver();
        const originalChain = chronicle.causationManager.getCurrentChain();
        const handle = (tenant: string) => {
            const request = new IncomingMessage(new Socket());
            request.url = `/${tenant}`;
            request.headers = { 'x-cratis-tenant-id': tenant, referer: 'https://example.com/' };
            return chronicle.withRequestCausation(request, async () => {
                await Promise.resolve();
                const entries = chronicle.causationManager.getCurrentChain().slice(originalChain.length);
                return {
                    namespace: resolveNamespace().value,
                    routes: entries.map(entry => entry.properties.route),
                    hasReferer: entries.some(entry => 'referer' in entry.properties)
                };
            });
        };

        const pending = Promise.all([handle('first'), handle('second')]);
        const caller = { chain: chronicle.causationManager.getCurrentChain(), namespace: resolveNamespace().value };

        ({ requests: await pending, caller }).should.deep.equal({
            requests: [
                { namespace: 'first', routes: ['/first'], hasReferer: false },
                { namespace: 'second', routes: ['/second'], hasReferer: false }
            ],
            caller: { chain: originalChain, namespace: 'Default' }
        });
    });
});
