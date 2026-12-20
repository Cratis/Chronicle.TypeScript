// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClosedStreamDimensions } from '../../eventSequences/ClosedStreamDimensions.js';
import { getEventTypeFor, getEventTypeMetadata } from '../eventTypeDecorator.js';
import type { ClosesStreamCapture } from './ClosesStreamCapture.js';
import type { ClosesStreamOptions } from './ClosesStreamOptions.js';
import { ConflictingClosesStreamDeclarations } from './ConflictingClosesStreamDeclarations.js';
import { ConstraintBuilder, type ConstraintCapture } from './ConstraintBuilder.js';
import { combineConstraintEventSequences } from './ConstraintEventSequences.js';
import { MissingNameForClosesStreamConstraint } from './MissingNameForClosesStreamConstraint.js';
import { PropertyDoesNotExistOnEventType } from './PropertyDoesNotExistOnEventType.js';
import { getClosesStreamMetadata } from './closesStream.js';

const defaultDimensions = ClosedStreamDimensions.eventSourceId | ClosedStreamDimensions.eventStreamType | ClosedStreamDimensions.eventStreamId;

function compileDeclaration(eventType: Function, options: ClosesStreamOptions): ClosesStreamCapture {
    const { eventStreamIdFrom, reopenedBy = [] } = options;
    const eventTypeIds = [getEventTypeFor(eventType).id.value];
    const reopenedByEventTypeIds = [...new Set(reopenedBy.map(type => getEventTypeFor(type).id.value))];
    let dimensions = options.dimensions ?? defaultDimensions;
    if (eventStreamIdFrom !== undefined) {
        for (const type of [eventType, ...reopenedBy]) {
            // The members the event type's schema was generated from, resolved once and cached; no event constructor runs here.
            if (!getEventTypeMetadata(type)?.members.has(eventStreamIdFrom)) {
                throw new PropertyDoesNotExistOnEventType(getEventTypeFor(type).id.value, eventStreamIdFrom);
            }
        }
        dimensions |= ClosedStreamDimensions.eventStreamId;
    }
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
    for (const eventType of eventTypes) {
        const options = getClosesStreamMetadata(eventType);
        if (!options) continue;
        const name = options.name ?? eventType.name;
        if (name.length === 0) throw new MissingNameForClosesStreamConstraint();
        const declaration = compileDeclaration(eventType, options);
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
