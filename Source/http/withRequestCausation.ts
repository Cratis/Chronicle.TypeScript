// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IncomingMessage } from 'node:http';
import { CausationType, causationManager } from '../auditing/index.js';
import { requestContext } from './requestContext.js';

const requestCausationType = new CausationType('ASP.NET Request');

type RequestRoute = {
    readonly routeTemplate?: string;
    readonly routeValues?: Readonly<Record<string, string | null | undefined>>;
};

type RequestCausationOptions = {
    /**
     * Which request details to record. `all` is the default. `routeTemplateOnly` records the method and
     * the route template supplied by the caller, or only the method when there is no template.
     */
    readonly causationRequestDetails?: 'all' | 'routeTemplateOnly';
};

/**
 * Runs a handler with request causation and namespace resolution scoped to its async context.
 * @param request - The Node HTTP request. The request establishes context even for `/.cratis` routes, which are not audited.
 * @param handler - The synchronous or asynchronous handler to run in the request scope.
 * @param matchedRoute - Optional template and route values supplied by the application's router.
 * @param options - Optional settings that choose which request details to record.
 * @returns The result of the handler.
 */
export function withRequestCausation<T>(
    request: IncomingMessage,
    handler: () => T,
    matchedRoute?: RequestRoute,
    { causationRequestDetails = 'all' }: RequestCausationOptions = {}
): T {
    return requestContext.run(request, () => {
        // An absolute-form request target includes the authority; only audit its path and query.
        const target = (request.url ?? '').replace(/^https?:\/\/[^/?]+/i, '');
        const queryStart = target.indexOf('?');
        const route = decodeRequestPath(queryStart < 0 ? target : target.slice(0, queryStart));
        if (/^\/\.cratis(?:\/|$)/i.test(route)) return causationManager.run(handler);

        const query = queryStart < 0 ? '' : target.slice(queryStart);
        const properties = causationRequestDetails === 'all'
            ? requestProperties(request, route, query, matchedRoute)
            : reducedRequestProperties(request, matchedRoute);
        return causationManager.run(requestCausationType, properties, handler);
    });
}

function decodeRequestPath(path: string): string {
    try {
        // Like ASP.NET Request.Path, leave escaped slashes encoded to preserve segment boundaries.
        return decodeURIComponent(path.replace(/%(2f)/gi, '%25$1'));
    } catch {
        return path;
    }
}

function reducedRequestProperties({ method = '' }: IncomingMessage, { routeTemplate }: RequestRoute = {}): Record<string, string> {
    // Some routers expose a pattern that is not a string, such as a regular expression.
    return typeof routeTemplate === 'string' && routeTemplate ? { method, routeTemplate } : { method };
}

function requestProperties(request: IncomingMessage, route: string, query: string, matchedRoute: RequestRoute = {}): Record<string, string> {
    const { method = '', httpVersion, socket, headers } = request;
    const { host = '', origin, referer = '' } = headers;
    const properties: Record<string, string> = {
        route,
        method,
        host,
        protocol: httpVersion === '2.0' ? 'HTTP/2' : `HTTP/${httpVersion}`,
        scheme: 'encrypted' in socket && socket.encrypted === true ? 'https' : 'http',
        query
    };
    if (matchedRoute.routeTemplate) properties.routeTemplate = matchedRoute.routeTemplate;
    // .NET includes both properties only when Origin is present.
    if (origin !== undefined) {
        properties.origin = origin;
        properties.referer = referer;
    }
    for (const [key, value] of Object.entries(matchedRoute.routeValues ?? {})) {
        properties[`route-value:${key}`] = value ?? '';
    }
    return properties;
}
