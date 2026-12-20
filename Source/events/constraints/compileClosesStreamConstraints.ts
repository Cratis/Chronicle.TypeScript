// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClosedStreamDimensions } from '../../eventSequences/ClosedStreamDimensions.js';
import type { JsonSchema } from '../../schemas/index.js';
import { getEventTypeFor, getEventTypeMetadata, hasEventType } from '../eventTypeDecorator.js';
import type { ClosesStreamCapture } from './ClosesStreamCapture.js';
import type { ClosesStreamOptions } from './ClosesStreamOptions.js';
import { ConflictingClosesStreamDeclarations } from './ConflictingClosesStreamDeclarations.js';
import { ConstraintBuilder, type ConstraintCapture } from './ConstraintBuilder.js';
import { combineConstraintEventSequences } from './ConstraintEventSequences.js';
import { MissingNameForClosesStreamConstraint } from './MissingNameForClosesStreamConstraint.js';
import { PropertyDoesNotExistOnEventType } from './PropertyDoesNotExistOnEventType.js';
import { TypeIsNotAnEventType } from './TypeIsNotAnEventType.js';
import { getClosesStreamMetadata } from './closesStream.js';

const defaultDimensions = ClosedStreamDimensions.eventSourceId | ClosedStreamDimensions.eventStreamType | ClosedStreamDimensions.eventStreamId;

function hasSchemaProperty(schema: JsonSchema | undefined, path: string): boolean {
    for (const segment of path.split('.')) {
        const properties: JsonSchema['properties'] = schema?.items?.properties ?? schema?.properties;
        if (!properties || !Object.hasOwn(properties, segment)) return false;
        schema = properties[segment];
    }
    return true;
}

function validateStreamIdPath(type: Function, path: string | undefined): void {
    if (path !== undefined && !hasSchemaProperty(getEventTypeMetadata(type)?.schema, path)) {
        throw new PropertyDoesNotExistOnEventType(getEventTypeFor(type).id.value, path);
    }
}

function compileDeclaration(eventType: Function, options: ClosesStreamOptions, registeredTypes: ReadonlySet<Function>): ClosesStreamCapture {
    const { eventStreamIdFrom, reopenedBy = [] } = options;
    validateStreamIdPath(eventType, eventStreamIdFrom);
    const eventTypeIds = [getEventTypeFor(eventType).id.value];
    const reopeningIds = reopenedBy.map(type => {
        if (!registeredTypes.has(type) || !hasEventType(type)) throw new TypeIsNotAnEventType(type);
        validateStreamIdPath(type, eventStreamIdFrom);
        return getEventTypeFor(type).id.value;
    });
    const reopenedByEventTypeIds = [...new Set(reopeningIds)];
    let dimensions = options.dimensions ?? defaultDimensions;
    if (eventStreamIdFrom !== undefined) dimensions |= ClosedStreamDimensions.eventStreamId;
    return { eventTypeIds, dimensions, reopenedByEventTypeIds, eventStreamIdFrom };
}

function mergeClosure(name: string, existing: ClosesStreamCapture | undefined, declaration: ClosesStreamCapture): void {
    if (!existing || existing.dimensions !== declaration.dimensions || existing.eventStreamIdFrom !== declaration.eventStreamIdFrom) {
        throw new ConflictingClosesStreamDeclarations(name);
    }
    existing.eventTypeIds = [...new Set([...existing.eventTypeIds, ...declaration.eventTypeIds])];
    existing.reopenedByEventTypeIds = [...new Set([...existing.reopenedByEventTypeIds, ...declaration.reopenedByEventTypeIds])];
}

/** Adds closing constraints to existing captures, after other constraint kinds have been compiled. */
export function compileClosesStreamConstraints(eventTypes: readonly Function[], captures: Map<string, ConstraintCapture>): void {
    const registeredTypes = new Set(eventTypes);
    for (const eventType of eventTypes) {
        const options = getClosesStreamMetadata(eventType);
        if (!options) continue;
        const name = options.name ?? eventType.name;
        if (name.length === 0) throw new MissingNameForClosesStreamConstraint();
        const declaration = compileDeclaration(eventType, options, registeredTypes);
        const existing = captures.get(name);
        if (existing) {
            mergeClosure(name, existing.closesStream, declaration);
            existing.eventSequences = combineConstraintEventSequences([existing.eventSequences, options.eventSequences]);
        } else {
            const builder = new ConstraintBuilder(name);
            builder.forEventSequences(...(options.eventSequences ?? []));
            builder.capture.closesStream = declaration;
            captures.set(name, builder.capture);
        }
    }
}
