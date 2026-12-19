// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ResolvedEventRouting } from '../eventSources/ResolvedEventRouting.js';
import type { ConcurrencyScope } from './ConcurrencyScope.js';
import { getConcurrencyScopeDefinition, narrowingEventStreamType } from './ConcurrencyScopeBuilder.js';
import { ConcurrencyScopeStreamDoesNotMatchAppend } from './ConcurrencyScopeStreamDoesNotMatchAppend.js';

/**
 * Refuses a scope built for one stream of an event source definition when the append routes the same definition to
 * another stream. Scopes not built with `forEventSource`, and appends routed through another definition, stay independent.
 * @param scope - The explicit concurrency scope, if any.
 * @param routing - The resolved routing of an event the scope covers, if any.
 * @throws ConcurrencyScopeStreamDoesNotMatchAppend when the streams differ.
 */
export function validateConcurrencyScopeRoute(scope: ConcurrencyScope | undefined, routing: ResolvedEventRouting | undefined): void {
    const streamType = narrowingEventStreamType(scope?.eventStreamType);
    if (!scope || !routing || streamType === undefined) return;
    if (getConcurrencyScopeDefinition(scope) !== routing.definition.type) return;
    if (streamType !== routing.streamType) {
        throw new ConcurrencyScopeStreamDoesNotMatchAppend(routing.definition.name, streamType, routing.streamType);
    }
}

/**
 * Validates every explicit scope of a batch against the routing of each event it covers.
 * @param scopes - The explicit scopes by event source id.
 * @param events - The batch events.
 * @param routings - The resolved routing per event, aligned with the events.
 */
export function validateConcurrencyScopeRoutes(
    scopes: ReadonlyMap<string, ConcurrencyScope | undefined>,
    events: ReadonlyArray<{ eventSourceId: string }>,
    routings: ReadonlyArray<ResolvedEventRouting | undefined>
): void {
    events.forEach((event, index) => validateConcurrencyScopeRoute(scopes.get(event.eventSourceId), routings[index]));
}
