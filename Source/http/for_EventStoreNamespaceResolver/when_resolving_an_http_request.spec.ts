// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { IncomingMessage, type IncomingHttpHeaders } from 'node:http';
import { Socket } from 'node:net';
import { chai, describe, it } from 'vitest';
import * as chronicle from '../../index.js';

chai.should();

function withinRequest<T>(headers: IncomingHttpHeaders, resolve: () => T): T {
    const request = new IncomingMessage(new Socket());
    request.headers = headers;
    return chronicle.withRequestCausation(request, resolve);
}

describe('when resolving a namespace from an HTTP request', () => {
    it('should resolve one distinct trimmed header value or the default when none is supplied', () => {
        const resolveDefault = chronicle.createHeaderNamespaceResolver();
        const resolveCustom = chronicle.createHeaderNamespaceResolver('X-Tenant');
        const results = [
            withinRequest({ 'x-cratis-tenant-id': ' North , North , ' }, resolveDefault),
            withinRequest({ 'x-tenant': 'South' }, resolveCustom),
            withinRequest({ 'x-cratis-tenant-id': ' , ' }, resolveDefault),
            withinRequest({}, resolveDefault)
        ];

        results.map(namespace => namespace.value).should.deep.equal(['North', 'South', 'Default', 'Default']);
    });

    it('should reject a header carrying more than one distinct namespace', () => {
        const resolve = chronicle.createHeaderNamespaceResolver();

        (() => withinRequest({ 'x-cratis-tenant-id': 'North, north' }, resolve)).should.throw(TypeError);
    });

    it('should select the leftmost hostname label only when a usable subdomain is present', () => {
        const resolve = chronicle.subdomainNamespaceResolver;
        const hosts = ['North.region.example.com:8080', 'example.com:8080', 'bad host.example.com', undefined];
        const results = hosts.map(host => withinRequest({ host }, resolve).value);

        results.should.deep.equal(['North', 'Default', 'Default', 'Default']);
    });
});
