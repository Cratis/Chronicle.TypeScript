// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventContext } from '../events/EventContext.js';
import { InvalidEventContextPropertyError } from './InvalidEventContextPropertyError.js';

// EventContext is an interface (erased at runtime). Keep this exhaustive against its keys so
// additions/removals to the SDK type cannot silently leave registration validation out of date.
const contextProperties = {
    sequenceNumber: true,
    eventSourceId: true,
    eventStore: true,
    namespace: true,
    eventSourceType: true,
    eventStreamType: true,
    eventStreamId: true,
    subject: true,
    hash: true,
    causedBy: true,
    observationState: true,
    eventType: true,
    occurred: true,
    correlationId: true,
    causation: true,
    tags: true
    // eventSource, namedTags, compensationFor, appendedGeneration, rehearsal and branch are deliberately not
    // projectable: their kernel resolution is not part of the supported expression set.
} satisfies Record<Exclude<keyof EventContext,
    'eventSource' | 'namedTags' | 'compensationFor' | 'appendedGeneration' | 'rehearsal' | 'branch'>, true>;

// The kernel's DerivedPropertyFunctions registry requires the CLR spelling.
const derivedFunctions = new Map([['week', 'Week'], ['weekyear', 'WeekYear']]);
const identityProperties = new Set(['subject', 'name', 'userName']);

/** Normalize an SDK derived accessor name to its case-sensitive kernel name. */
export function derivedEventContextFunctionName(name: string): string | undefined {
    return derivedFunctions.get(name.toLowerCase());
}

function lower(segment: string): string {
    return segment.charAt(0).toLowerCase() + segment.slice(1);
}

// Accept only paths the kernel can resolve: a root property or an identity member of causedBy.
// causedBy.onBehalfOf is allowed only as a whole value: traversing it when it is missing makes the
// kernel construct identities recursively. Nothing inside the causation or tags collections, which a
// dotted path cannot traverse.
function validNestedPath(root: string, segments: string[]): boolean {
    if (segments.length === 0) return true;
    if (root !== 'causedBy') return false;
    const members = segments.map(lower);
    return members.length === 1 && (identityProperties.has(members[0]) || members[0] === 'onBehalfOf');
}

function normalizeMemberPath(segments: string[], contextProperty: string, propertyPath: string): void {
    const lastIndex = segments.length - 1;
    const lastSegment = segments[lastIndex];
    const isCall = lastSegment.endsWith('()');
    const derived = derivedEventContextFunctionName(isCall ? lastSegment.slice(0, -2) : lastSegment);
    const isOccurredAccessor = lastIndex === 1 && contextProperty === 'occurred';
    if (derived && isOccurredAccessor) {
        segments[lastIndex] = derived;
    } else if (isCall || !validNestedPath(contextProperty, segments.slice(1))) {
        throw new InvalidEventContextPropertyError(propertyPath);
    }
}

/** Build the expression read by Chronicle's event-context resolver, using CLR property casing. */
export function eventContextPropertyExpression(propertyPath: string): string {
    // The kernel accepts dotted CLR paths (and terminal derived-property functions) using
    // [A-Za-z.()]. Reject unsupported characters and unknown root properties before registration.
    const segments = propertyPath.split('.');
    const contextProperty = segments[0].charAt(0).toLowerCase() + segments[0].slice(1);
    if (!/^[A-Za-z]+(?:\.[A-Za-z]+)*(?:\(\))?$/.test(propertyPath) ||
        !Object.hasOwn(contextProperties, contextProperty)) {
        throw new InvalidEventContextPropertyError(propertyPath);
    }
    normalizeMemberPath(segments, contextProperty, propertyPath);
    const clrPath = segments.map(segment => segment.charAt(0).toUpperCase() + segment.slice(1)).join('.');
    return `$eventContext(${clrPath}${propertyPath.endsWith('()') ? '()' : ''})`;
}
