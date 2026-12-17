// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ChildrenDefinition, ProjectionDefinition } from '@cratis/chronicle.contracts';

/** Visits the event types used by an inbox projection, including descendant and removal clauses. */
export function* projectionSubscriptionEventTypes(definition: ProjectionDefinition | ChildrenDefinition): Iterable<string> {
    for (const entries of [definition.From, definition.Join, definition.RemovedWith, definition.RemovedWithJoin]) {
        for (const { Key } of entries ?? []) {
            if (Key) yield Key.Id;
        }
    }
    for (const child of Object.values(definition.Children ?? {})) yield* projectionSubscriptionEventTypes(child);
    for (const nested of Object.values(definition.Nested ?? {})) yield* projectionSubscriptionEventTypes(nested);
}
