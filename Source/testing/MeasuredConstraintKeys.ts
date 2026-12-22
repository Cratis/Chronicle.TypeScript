// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ConstraintCapture } from '../events/constraints/ConstraintBuilder.js';
import { UnsupportedEventSequenceOperation } from './UnsupportedEventSequenceOperation.js';

// constraints-field-key-measurements.json and constraints-case-sensitive-unicode.json: exact measured scalars,
// not general Unicode/control ranges. The unicode flag matches whole scalars, so lone or unmeasured surrogate
// combinations never match.
const measuredText = /^[\x00\x01\x08-\x0a\x0c\x0d\x20-\x7e\u00c4\u00c9\u00df\u00e4\u00e9\u00f8\u0141\u0142\u0301\u0308\u0394\u039b\u03b4\u03bb\u0411\u0416\u0431\u0436\u05e9\u0639\u20ac\u4e2d\u4eac\u5b57\u6771\u{10000}\u{10400}\u{1d11e}\u{1f600}\u{1f642}\u{20000}\u{10ffff}]*$/u;
const numericValues: Readonly<Record<string, readonly number[]>> = {
    decimal: [0.1, -1.2345, 1.2345678901234567, 0.000001],
    float: [0.1, -1.2345, 1.2345679]
};

/** Strings with measured JSON round-trip and kernel content-hash parity; never normalizes Unicode. */
export function isMeasuredText(value: string): boolean { return measuredText.test(value); }

/** The single-event, single-property, removal-free shape measured unscoped and per stream ID. */
export function isMeasuredTextKeyShape(capture: ConstraintCapture): boolean {
    const unique = capture.uniqueConstraint;
    const { perEventSourceType, perEventStreamType } = capture.scope;
    return !!unique && !perEventSourceType && !perEventStreamType && unique.removedWithEventTypeId === undefined &&
        !unique.removedWithEventTypeIds?.length && unique.eventDefinitions.length === 1 && unique.eventDefinitions[0].properties.length === 1;
}

/** The unscoped, single-event shapes with one separate remover measured by constraints-unicode-{single,pair}-*.json. */
export function isMeasuredUnicodeLifecycleShape(capture: ConstraintCapture): boolean {
    const unique = capture.uniqueConstraint;
    if (!unique || unique.eventDefinitions.length !== 1) return false;
    if (Object.values(capture.scope).some(Boolean) || capture.eventSequences?.length) return false;
    const [claim] = unique.eventDefinitions;
    return [1, 2].includes(claim.properties.length) && hasSeparateRemover(unique, claim.eventTypeId);
}

function hasSeparateRemover(unique: NonNullable<ConstraintCapture['uniqueConstraint']>, claimingType: string): boolean {
    if (unique.removalEventDefinitions?.length) return false;
    const removers = new Set([unique.removedWithEventTypeId, ...(unique.removedWithEventTypeIds ?? [])]);
    removers.delete(undefined);
    return removers.size === 1 && !removers.has(claimingType);
}

const basicKeySchemas = new Set(['boolean/undefined', 'string/undefined', 'string/guid', 'number/undefined', 'number/double']);
type DefinitionShape = { scoped: boolean; isolated: boolean; definitions: number; ignoreCasing: boolean };

function isolatedMeasurement(options: DefinitionShape, properties: number): boolean {
    return options.isolated && !options.scoped && !options.ignoreCasing && options.definitions === 1 && properties === 1;
}

/** Existing unique-key schemas plus the isolated decimal/float measurements. */
export function supportsMeasuredKeySchema(schema: { type?: string; format?: string } | undefined,
    options: DefinitionShape, properties: number): boolean {
    if (basicKeySchemas.has(`${schema?.type}/${schema?.format}`)) return true;
    if (schema?.type !== 'number' || !isMeasuredNumericFormat(schema.format)) return false;
    return isolatedMeasurement(options, properties);
}

/** The numeric schemas measured by the raw-JSON oracle, not a promise about other values. */
export function isMeasuredNumericFormat(format: string | undefined): boolean {
    return format === 'decimal' || format === 'float';
}

/** Exact input values with matching key spelling, content and hash, in an isolated definition only. */
export function measuredNumericKey(value: unknown, format: string, name: string, enabled: boolean): string {
    const candidates = enabled ? numericValues[format] ?? [] : [];
    if (typeof value === 'number' && candidates.includes(value)) return String(value);
    throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
        `Only explicitly measured ${format} numeric key values in isolated, unscoped single-property constraints are fixture-backed.`);
}
