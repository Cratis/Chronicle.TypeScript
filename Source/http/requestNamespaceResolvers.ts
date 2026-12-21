// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { validateHeaderName } from 'node:http';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { requestContext } from './requestContext.js';

/**
 * Creates a resolver for one distinct, non-blank namespace in a request header.
 * @param headerName - The case-insensitive header name. Defaults to `x-cratis-tenant-id`.
 * @returns A resolver that uses `Default` for a missing header or request and rejects conflicting values.
 * @throws {TypeError} If the configured header name is not a valid HTTP field name.
 */
export function createHeaderNamespaceResolver(headerName = 'x-cratis-tenant-id'): () => EventStoreNamespaceName {
    validateHeaderName(headerName);
    const name = headerName.toLowerCase();
    return () => {
        const header = requestContext.getStore()?.headers[name];
        const values = Array.isArray(header) ? header : typeof header === 'string' ? [header] : [];
        const namespaces = new Set(values.flatMap(value => value.split(',').map(part => part.trim()).filter(Boolean)));
        if (namespaces.size > 1) throw new TypeError('The namespace header contains more than one distinct namespace.');
        const [namespace] = namespaces;
        return namespace === undefined ? EventStoreNamespaceName.default : new EventStoreNamespaceName(namespace);
    };
}

/**
 * Resolves the namespace from the leftmost label of a request hostname with more than two labels.
 * Falls back to `Default` when the request has no usable hostname or the hostname has too few labels.
 * @returns The namespace selected by the current request hostname.
 */
export function subdomainNamespaceResolver(): EventStoreNamespaceName {
    const host = requestContext.getStore()?.headers.host ?? '';
    const hostname = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*\.?)(?::\d*)?$/i.exec(host)?.[1];
    const labels = hostname?.split('.') ?? [];
    return labels.length > 2 ? new EventStoreNamespaceName(labels[0]) : EventStoreNamespaceName.default;
}
