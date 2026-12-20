// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';

const PUBLISH_TO_METADATA_KEY = 'chronicle:publishTo';

/**
 * Selects the output event sequence for projections and reducers targeting this event type.
 * @param sequence - The destination sequence. Only public event types can target the outbox; the event log is not a valid target.
 * @returns A class decorator for the output event type.
 */
export function publishTo(sequence: EventSequenceId | string): ClassDecorator {
    return target => { Reflect.defineMetadata(PUBLISH_TO_METADATA_KEY, sequence.toString(), target); };
}

/**
 * Gets the explicitly selected destination of an event type.
 * @param target - The event type constructor.
 * @returns The event sequence ID, or undefined when the event type has not opted in to publication.
 */
export function getPublishingSequenceFor(target: Function): string | undefined {
    return Reflect.getOwnMetadata(PUBLISH_TO_METADATA_KEY, target);
}
