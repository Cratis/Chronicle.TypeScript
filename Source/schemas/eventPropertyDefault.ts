// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer } from '@cratis/fundamentals';

/** Encodes one default as the same JSON value an event member would carry. */
export function encodeEventPropertyDefault(target: Function, member: string, value: unknown): string {
    const name = `${target.name}.${member}`;
    if (value === null || value === undefined) {
        throw new TypeError(`${name}: use nullable instead of a null or undefined default.`);
    }

    try {
        if (isJsonWritable(value, new WeakSet())) {
            // The event serializer handles arrays as member values, not as root instances.
            const encoded = JsonSerializer.serialize({ value });
            const json = encoded.slice('{"value":'.length, -1);
            if (encoded.startsWith('{"value":') && json !== 'null') return json;
        }
    } catch {
        // Converter errors may contain the default. Do not include them in the diagnostic.
    }
    throw new TypeError(`${name}: the default cannot be written as JSON.`);
}

function isJsonWritable(value: unknown, ancestors: WeakSet<object>): boolean {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value !== 'object' || ancestors.has(value)) return false;

    ancestors.add(value);
    const entries = Array.isArray(value) ? Array.from(value) : Object.values(Object.getOwnPropertyDescriptors(value))
        .map(descriptor => 'value' in descriptor ? descriptor.value : descriptor.get?.call(value));
    const writable = Object.getOwnPropertySymbols(value).length === 0 && entries.every(entry =>
        (!Array.isArray(value) && entry === undefined) || isJsonWritable(entry, ancestors));
    ancestors.delete(value);
    return writable;
}
