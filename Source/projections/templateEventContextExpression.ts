// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { InvalidEventContextPropertyError } from './InvalidEventContextPropertyError.js';

interface ContextType {
    readonly scalar?: boolean;
    readonly calendar?: boolean;
    readonly members?: Readonly<Record<string, ContextType>>;
}

const scalar: ContextType = { scalar: true };
const collection: ContextType = {};
const text = { scalar: true, members: { Length: scalar } };

function concept(value: ContextType, members: Record<string, ContextType> = {}): ContextType {
    return { scalar: value.scalar, members: { Value: value, ...members } };
}

function scalarMembers(...names: string[]): Record<string, ContextType> {
    return Object.fromEntries(names.map(name => [name, scalar]));
}

// Match readable public instance properties, not static members or properties requiring an index.
const duration = { scalar: true, members: scalarMembers(
    'Days', 'Hours', 'Microseconds', 'Milliseconds', 'Minutes', 'Nanoseconds', 'Seconds', 'Ticks',
    'TotalDays', 'TotalHours', 'TotalMicroseconds', 'TotalMilliseconds', 'TotalMinutes', 'TotalNanoseconds', 'TotalSeconds'
) };
const dateMembers = {
    ...scalarMembers('Day', 'DayOfWeek', 'DayOfYear', 'Hour', 'Microsecond', 'Millisecond', 'Minute', 'Month', 'Nanosecond', 'Second', 'Ticks', 'Year'),
    TimeOfDay: duration
};
const dateTimeMembers: Record<string, ContextType> = { ...dateMembers, Kind: scalar };
const dateTime = { scalar: true, calendar: true, members: dateTimeMembers };
dateTimeMembers.Date = dateTime;

const identityMembers: Record<string, ContextType> = { Subject: text, Name: text, UserName: text };
const identity = { members: identityMembers };
identityMembers.OnBehalfOf = identity;

const sequenceNumber = concept(scalar, scalarMembers('IsActualValue', 'IsUnavailable', 'IsBeforeFirst'));
const generation = concept(scalar);

// Both pinned kernels (CI v19.245.0 and oracle v19.251.0) read public CLR EventContext
// properties. TemplateExpression.IsScalarContextPath unwraps concepts at the leaf.
// Other SDK context mappings retain their existing, more restrictive path contract.
const eventContext: ContextType = { members: {
    EventType: { members: { Id: concept(text), Generation: generation, Tombstone: scalar } },
    EventSourceType: concept(text, { IsDefaultOrUnspecified: scalar }),
    EventSourceId: concept(text, { IsSpecified: scalar }),
    EventStreamType: concept(text, { IsAll: scalar }),
    EventStreamId: concept(text, { IsDefault: scalar }),
    SequenceNumber: sequenceNumber,
    Occurred: { scalar: true, calendar: true, members: {
        ...dateMembers, Date: dateTime, DateTime: dateTime, LocalDateTime: dateTime, UtcDateTime: dateTime,
        Offset: duration, TotalOffsetMinutes: scalar, UtcTicks: scalar
    } },
    EventStore: concept(text),
    Namespace: concept(text),
    CorrelationId: concept({ scalar: true, members: { Variant: scalar, Version: scalar } }),
    Causation: collection,
    CausedBy: identity,
    Tags: collection,
    Hash: concept(text),
    ObservationState: scalar,
    Subject: concept(text, { IsSet: scalar }),
    SubjectIsEventSourceId: scalar,
    EventSource: concept(text, { IsSet: scalar }),
    CompensationFor: sequenceNumber,
    AppendedGeneration: generation,
    Rehearsal: concept(text, { Physical: text }),
    Branch: { members: { Name: concept(text), Id: concept(text) } },
    NamedTags: collection
} };

const derivedFunctions = new Map([['week', 'Week'], ['weekyear', 'WeekYear']]);

function memberType(segments: readonly string[]): ContextType | undefined {
    let type: ContextType | undefined = eventContext;
    for (const segment of segments) {
        const members: ContextType['members'] = type?.members;
        if (!members || !Object.hasOwn(members, segment)) return undefined;
        type = members[segment];
    }
    return type;
}

function scalarPath(segments: string[], isCall: boolean): string | undefined {
    const last = segments.length - 1;
    const derived = derivedFunctions.get(segments[last].toLowerCase());
    if (derived) {
        if (!memberType(segments.slice(0, last))?.calendar) return undefined;
        segments[last] = derived;
    } else if (isCall || !memberType(segments)?.scalar) {
        return undefined;
    }
    return segments.join('.');
}

/** Build a template hole that resolves to a scalar event context value. */
export function templateEventContextExpression(propertyPath: string): string {
    const match = /^([A-Za-z]+(?:\.[A-Za-z]+)*)(\(\))?$/.exec(propertyPath);
    if (!match) throw new InvalidEventContextPropertyError(propertyPath);

    const [, path, call = ''] = match;
    const segments = path.split('.').map(segment => segment.charAt(0).toUpperCase() + segment.slice(1));
    const resolved = scalarPath(segments, call !== '');
    if (!resolved) throw new InvalidEventContextPropertyError(propertyPath);
    return `$eventContext(${resolved}${call})`;
}
