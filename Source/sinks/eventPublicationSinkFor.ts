// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventSequenceSinkConfiguration } from '@cratis/chronicle.contracts';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { getEventTypeMetadata } from '../events/eventTypeDecorator.js';
import { isPublicEventType } from '../events/publicEventDecorator.js';
import { EventLogIsNotAPublicationTarget } from './EventLogIsNotAPublicationTarget.js';
import { PrivateEventTypeCannotBePublishedToOutbox } from './PrivateEventTypeCannotBePublishedToOutbox.js';
import { getPublishingSequenceFor } from './publishToDecorator.js';

/** Resolves and validates the event sequence sink for a projection or reducer's output type. */
export function eventPublicationSinkFor(type?: Function, eventStore?: string): EventSequenceSinkConfiguration | undefined {
    if (!type) return undefined;
    const destination = getPublishingSequenceFor(type);
    if (destination === undefined) return undefined;

    const metadata = getEventTypeMetadata(type);
    if (!metadata) throw new Error(`@publishTo requires an event type, but '${type.name}' is not an event type.`);
    const isPublic = isPublicEventType(type, eventStore);
    validateTarget(destination, type.name, isPublic, eventStore);

    const eventType = metadata.eventType;
    return {
        EventType: { Id: eventType.id.value, Generation: eventType.generation.value, Tombstone: eventType.tombstone },
        EventSequence: destination,
        IsPublic: isPublic
    };
}

function validateTarget(destination: string, typeName: string, isPublic: boolean, eventStore?: string): void {
    if (destination === EventSequenceId.eventLog.value) throw new EventLogIsNotAPublicationTarget(typeName);
    if (destination === EventSequenceId.outbox.value && !isPublic) {
        throw new PrivateEventTypeCannotBePublishedToOutbox(typeName, eventStore);
    }
}
