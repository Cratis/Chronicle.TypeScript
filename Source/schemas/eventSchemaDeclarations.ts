// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer } from '@cratis/fundamentals';
import { TypeIntrospector } from '../types/TypeIntrospector.js';
import type { JsonSchema } from './JsonSchema.js';
import { requireEventPropertyDefault } from './eventPropertyDefault.js';
import { declaredEventPropertyOptions, type DeclaredEventPropertyOptions } from './jsonSchemaProperty.js';
import { elidedSchemaItems, getArrayElementType } from './JsonSchemaGenerator.js';
import { schemaDeclaredTypes } from './schemaDeclaredTypes.js';

interface EventSchemaDeclarations {
    schema: JsonSchema;
    propertyDefaults: Record<string, string>;
}

const validatedSchemas = new WeakSet<JsonSchema>();

/** Rejects invalid event declarations the first time a schema is resolved. */
export function validateEventSchema(schema: JsonSchema): JsonSchema {
    if (!validatedSchemas.has(schema)) {
        eventSchemaDeclarations(schema);
        validatedSchemas.add(schema);
    }
    return schema;
}

/**
 * Builds the event wire schema without marking the SDK's structural schema.
 * The result is not kept: the structural schema is public and can be adjusted until it is registered.
 */
export function eventSchemaDeclarations(schema: JsonSchema): EventSchemaDeclarations {
    const result = { schema: JSON.parse(JSON.stringify(schema)) as JsonSchema, propertyDefaults: {} };
    applyDeclarations(schema, result.schema, '', result.propertyDefaults);
    return result;
}

/** Event declarations on a nested value class do not apply to its read-model use. */
export function rejectReadModelEventOptions(type: Function): void {
    const [first] = declaredEventPropertyOptions(type);
    if (first) throw new TypeError(`${type.name}.${first[0]}: nullable and default are only supported for event members.`);
}

function applyDeclarations(original: JsonSchema, wire: JsonSchema, path: string, defaults: Record<string, string>): void {
    const elided = elidedSchemaItems.get(original);
    if (elided) rejectElidedItemOptions(elided.type, new Set());

    const type = schemaDeclaredTypes.get(original);
    if (type) {
        for (const [member, options] of declaredEventPropertyOptions(type)) {
            const pointer = `${path}/properties/${escapePointerToken(member)}`;
            const value = applyMemberDeclaration(type, member, options, original.properties, wire.properties);
            if (value !== undefined) defaults[pointer] = value;
        }
    }

    for (const [member, property] of Object.entries(original.properties ?? {})) {
        // A user can blank a member of the public schema. JSON has no place for it, so neither has the wire schema.
        const wireProperty = wire.properties?.[member];
        if (wireProperty) applyDeclarations(property, wireProperty, `${path}/properties/${escapePointerToken(member)}`, defaults);
    }
    if (original.items && wire.items) applyDeclarations(original.items, wire.items, `${path}/items`, defaults);
}

function rejectElidedItemOptions(type: Function, visited: Set<Function>): void {
    if (visited.has(type)) return;
    visited.add(type);

    const [first] = declaredEventPropertyOptions(type);
    if (first) throw new TypeError(`${type.name}.${first[0]}: the list item member is not represented in the event schema.`);

    // Follow declared types rather than generating a schema for the elided subtree: it can be recursive.
    // Only declarations are read. This runs for every event, and must not construct a class nobody asked to be constructed.
    for (const [name, memberType] of TypeIntrospector.getDeclaredMembers(type)) {
        const nestedType = !memberType || memberType === Array ? getArrayElementType(type, name) : memberType;
        if (nestedType) rejectElidedItemOptions(nestedType, visited);
    }
}

function applyMemberDeclaration(
    type: Function,
    member: string,
    options: DeclaredEventPropertyOptions,
    original?: Record<string, JsonSchema>,
    wire?: Record<string, JsonSchema>
): string | undefined {
    const name = `${type.name}.${member}`;
    if (!original || !Object.hasOwn(original, member)) {
        throw new TypeError(`${name}: the member has no resolved type in the event schema.`);
    }
    const property = original[member];
    const format = property.format ?? '';
    if (options.nullable && !format.endsWith('?')) wire![member].format = `${format}?`;
    if (!options.default) return undefined;

    const json = requireEventPropertyDefault(type, member, options.default);
    if (!fitsSchema(JSON.parse(json), property)) {
        throw new TypeError(`${name}: the default does not fit the member's declared type.`);
    }
    return json;
}

function escapePointerToken(member: string): string {
    return member.replaceAll('~', '~0').replaceAll('/', '~1');
}

function fitsSchema(value: unknown, schema: JsonSchema): boolean {
    if (schema.enum && !schema.enum.some(allowed => allowed === value)) return false;
    switch (schema.type) {
        case 'array': return fitsArraySchema(value, schema);
        case 'object': return isObject(value) && fitsObjectSchema(value, schema);
        case 'string': return typeof value === 'string' && fitsStringFormat(value, schema.format);
        case 'integer': return Number.isInteger(value);
        case 'number': return Number.isFinite(value);
        case 'boolean': return typeof value === 'boolean';
        default: return false;
    }
}

function fitsArraySchema(value: unknown, schema: JsonSchema): boolean {
    if (!Array.isArray(value)) return false;
    const items = elidedSchemaItems.get(schema)?.resolve() ?? schema.items;
    return !items || value.every(item => fitsSchema(item, items));
}

function isObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fitsObjectSchema(value: Record<string, unknown>, schema: JsonSchema): boolean {
    const properties = schema.properties;
    if (!properties) return true;

    const type = schemaDeclaredTypes.get(schema);
    const nullable = new Set(type ? declaredEventPropertyOptions(type).filter(([, option]) => option.nullable).map(([name]) => name) : []);
    return Object.entries(value).every(([name, entry]) => {
        if (name === JsonSerializer.DerivedTypeIdProperty) return typeof entry === 'string';
        if (!Object.hasOwn(properties, name)) return schema.additionalProperties !== false;
        return entry === null ? nullable.has(name) : fitsSchema(entry, properties[name]);
    });
}

function fitsStringFormat(value: string, format?: string): boolean {
    if (format === 'guid') return /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
    if (format === 'date-time') return /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i.test(value) && Number.isFinite(Date.parse(value));
    return true;
}
