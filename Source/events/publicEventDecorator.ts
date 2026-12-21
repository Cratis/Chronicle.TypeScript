// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { getEventStoreFor } from './eventStoreDecorator.js';

const PUBLIC_EVENT_METADATA_KEY = 'chronicle:publicEvent';

/**
 * Marks an event type as part of the event store's public contract.
 * @param target - The event type constructor.
 */
export function publicEvent(target: Function): void {
    Reflect.defineMetadata(PUBLIC_EVENT_METADATA_KEY, true, target);
}

/**
 * Determines whether an event type is public, including ownership when opting in to publication.
 * @param target - The event type constructor.
 * @param publishingStore - The store hosting an explicit event publication, if applicable.
 * @returns Whether the event type is public for this registration.
 */
export function isPublicEventType(target: Function, publishingStore?: string): boolean {
    return Reflect.hasOwnMetadata(PUBLIC_EVENT_METADATA_KEY, target) ||
        (publishingStore !== undefined && getEventStoreFor(target) === publishingStore);
}
