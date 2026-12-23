// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer } from '@cratis/fundamentals';

/** A default as it was when it was declared: its JSON, or why it has none. */
export type EncodedEventPropertyDefault = { readonly json: string } | { readonly problem: string };

/** Encodes one default as the same JSON value an event member would carry. */
export function encodeEventPropertyDefault(value: unknown): EncodedEventPropertyDefault {
    if (value === null || value === undefined) {
        return { problem: 'use nullable instead of a null or undefined default.' };
    }

    try {
        if (isJsonWritable(value, new WeakSet())) {
            // The event serializer handles arrays as member values, not as root instances.
            const encoded = JsonSerializer.serialize({ value });
            const json = encoded.slice('{"value":'.length, -1);
            if (encoded.startsWith('{"value":') && json !== 'null') return { json };
        }
    } catch {
        // Converter errors may contain the default. Do not include them in the diagnostic.
    }
    return { problem: 'the default cannot be written as JSON.' };
}

/** Gets the JSON of a declared default, or throws an error that names its member. */
export function requireEventPropertyDefault(target: Function, member: string, encoded: EncodedEventPropertyDefault): string {
    if ('problem' in encoded) throw new TypeError(`${target.name}.${member}: ${encoded.problem}`);
    return encoded.json;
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
