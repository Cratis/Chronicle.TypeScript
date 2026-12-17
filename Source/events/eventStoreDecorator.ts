// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';

const EVENT_STORE_METADATA_KEY = 'chronicle:eventStore';

/**
 * Declares the source event store on an event type, reactor, or reducer.
 * On an observer this cannot be combined with an explicit event sequence.
 * @param name - The source event store name.
 * @returns A class decorator.
 */
export function eventStore(name: string): ClassDecorator {
    if (!name.trim()) throw new Error('Event store name must not be empty.');
    return (target: object) => { Reflect.defineMetadata(EVENT_STORE_METADATA_KEY, name, target); };
}

/**
 * Gets the declared source event store, including inherited metadata.
 * @param target - The event type or observer constructor.
 * @returns The configured store name, or undefined if no store was declared.
 */
export function getEventStoreFor(target: Function): string | undefined {
    return Reflect.getMetadata(EVENT_STORE_METADATA_KEY, target) as string | undefined;
}
