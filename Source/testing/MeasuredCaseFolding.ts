// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ConstraintCapture } from '../events/constraints/ConstraintBuilder.js';

// constraints-ignore-casing-measurements.json: only these non-ASCII inputs were measured against string.ToLowerInvariant.
const measuredNonAsciiLower = new Map([
    ['\u00c4', '\u00e4'], ['\u00c9', '\u00e9'], ['\u00df', '\u00df'], ['\u00e4', '\u00e4'],
    ['\u00e9', '\u00e9'], ['\u00f8', '\u00f8'], ['\u0130', '\u0130'], ['\u0131', '\u0131'],
    ['\u0141', '\u0142'], ['\u0142', '\u0142'], ['\u0301', '\u0301'], ['\u0308', '\u0308'],
    ['\u0394', '\u03b4'], ['\u039b', '\u03bb'], ['\u03a3', '\u03c3'], ['\u03a9', '\u03c9'],
    ['\u03b4', '\u03b4'], ['\u03bb', '\u03bb'], ['\u03c2', '\u03c2'], ['\u03c3', '\u03c3'],
    ['\u0411', '\u0431'], ['\u0416', '\u0436'], ['\u0431', '\u0431'], ['\u0436', '\u0436'],
    ['\u05e9', '\u05e9'], ['\u0639', '\u0639'], ['\u2126', '\u03c9'], ['\u212a', 'k'],
    ['\u4e2d', '\u4e2d'], ['\u5b57', '\u5b57']
]);
const provenAsciiScalar = /^[A-Za-z0-9 .@_:\-|{}$]$/;

/** Text whose .NET lower-invariant mapping was captured by the packaged oracle; no normalization or full folding. */
export function isMeasuredCasingText(value: string): boolean {
    for (const scalar of value) {
        if (!provenAsciiScalar.test(scalar) && !measuredNonAsciiLower.has(scalar)) return false;
    }
    return true;
}

/** Applies the measured lower-invariant mapping, not JavaScript Unicode casing. */
export function measuredLowerInvariant(value: string): string {
    return value.replace(/[A-Z]/g, letter => String.fromCharCode(letter.charCodeAt(0) + 32))
        .replace(/[^\x00-\x7f]/gu, scalar => measuredNonAsciiLower.get(scalar) ?? scalar);
}

/** The unscoped, single-property, removal-free ignoreCasing shape, measured with one installed definition. */
export function isMeasuredCasingShape(capture: ConstraintCapture): boolean {
    const unique = capture.uniqueConstraint;
    return !!unique?.ignoreCasing && !Object.values(capture.scope).some(Boolean) && unique.removedWithEventTypeId === undefined &&
        !unique.removedWithEventTypeIds?.length && unique.eventDefinitions.length === 1 && unique.eventDefinitions[0].properties.length === 1;
}
