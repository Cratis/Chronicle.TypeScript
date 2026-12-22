// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { NamedTag } from './NamedTag.js';

// A unit of work preflights all of its batches. Keep the resolved tags on its private copies so the
// individual appends don't run enrichers again, and callers cannot opt out by setting an entry field.
const preparedTags = new WeakMap<object, NamedTag[]>();

export function withPreparedEventTags<T extends object>(entry: T, tags: NamedTag[]): T {
    const copy = { ...entry };
    preparedTags.set(copy, tags);
    return copy;
}

export function getPreparedEventTags(entry: object): NamedTag[] | undefined {
    return preparedTags.get(entry);
}
