// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { deserialize, serialize } from 'node:v8';
import { Fields, JsonSerializer, type Constructor } from '@cratis/fundamentals';

/** Builds the detached event seen by prepare-time enrichment, without changing the wire content. */
export function createEnrichmentSnapshot(event: object, eventType: Constructor<object>, captured: string): object {
    const snapshot = JsonSerializer.deserialize(eventType, captured);
    const rehydrated = new Set<PropertyKey>(Fields.getFieldsForType(eventType).map(field => field.name));
    rehydrated.add(JsonSerializer.DerivedTypeIdProperty);
    for (const key of Reflect.ownKeys(event)) {
        if (!rehydrated.has(key)) restoreOwnDataProperty(event, snapshot, key);
    }
    return snapshot;
}

function restoreOwnDataProperty(event: object, snapshot: object, key: PropertyKey): void {
    const source = Object.getOwnPropertyDescriptor(event, key);
    if (!source || !('value' in source)) return;

    const target = Object.getOwnPropertyDescriptor(snapshot, key);
    if (!canRestoreProperty(snapshot, target)) return;

    let value: unknown;
    try {
        value = cloneValue(source.value);
    } catch {
        // Leave unsupported values at their constructor defaults rather than retaining the original.
        return;
    }
    Object.defineProperty(snapshot, key, target ? { value } : { ...source, value });
}

function canRestoreProperty(snapshot: object, target: PropertyDescriptor | undefined): boolean {
    if (!target) return Object.isExtensible(snapshot);
    return 'value' in target && (target.configurable === true || target.writable === true);
}

function cloneValue(value: unknown): unknown {
    if (typeof value === 'function' || (typeof value === 'object' && value !== null)) {
        // Unlike structuredClone, the V8 round trip cannot keep shared buffer memory live.
        return deserialize(serialize(value));
    }
    return value;
}
