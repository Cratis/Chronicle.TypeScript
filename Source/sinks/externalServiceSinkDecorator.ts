// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import type { ExternalServiceReplay } from './ExternalServiceReplay.js';

const EXTERNAL_SERVICE_SINK_METADATA_KEY = 'chronicle:externalServiceSink';

/** A further external service a read model is written to, after the first. */
export interface ExternalServiceSinkTarget {
    /** The name of the registered external service. A service can be named only once. */
    readonly service: string;

    /** The name of the operation that creates or replaces an instance. */
    readonly upsert: string;

    /** The name of the operation that reads an instance back. Required. */
    readonly read: string;

    /** The name of the operation that removes an instance. Without it, removals are refused. */
    readonly remove?: string;
}

/** The operations of an external service a read model is stored with. */
export interface ExternalServiceSinkOptions {
    /** The name of the operation that creates or replaces an instance. */
    readonly upsert: string;

    /** The name of the operation that removes an instance. Without it, removals are refused. */
    readonly remove?: string;

    /** The name of the operation that reads an instance back. Required: the previous state is read back from the service. */
    readonly read: string;

    /**
     * Whether the state can be replayed. Only narrows what the write operations allow. Defaults to `derived`: replayable
     * when every write operation the sink uses is idempotent. `allowed` over a write that is not idempotent is refused
     * when the read model is registered.
     */
    readonly replay?: ExternalServiceReplay;

    /**
     * Further services the same state is written to, in order after the first. A removal goes the other way, the last
     * service first, so a resource that depends on another is removed before the one it depends on.
     */
    readonly then?: readonly ExternalServiceSinkTarget[];
}

/** The external service sink declared on a read model type. */
export interface ExternalServiceSinkMetadata extends ExternalServiceSinkOptions {
    /** The name of the registered external service. */
    readonly service: string;
}

/**
 * Stores a read model, projected or reduced, in an external HTTP or gRPC service instead of in Chronicle. The external
 * service is the storage: nothing is materialized in Chronicle, and the read model is in the shape the service expects.
 * The service and its named operations are registered with `eventStore.externalServices.register`, and the service must
 * allow writes.
 * @param service - The name of the registered external service.
 * @param options - The operations of the service to use, and whether the state can be replayed.
 * @returns A class decorator for the read model type.
 */
export function externalServiceSink(service: string, options: ExternalServiceSinkOptions): ClassDecorator {
    return target => { Reflect.defineMetadata(EXTERNAL_SERVICE_SINK_METADATA_KEY, { service, ...options }, target); };
}

/**
 * Gets the external service sink declared on a read model type.
 * @param target - The read model type constructor.
 * @returns The declared sink, or undefined when the read model is not stored in an external service.
 */
export function getExternalServiceSink(target: Function): ExternalServiceSinkMetadata | undefined {
    return Reflect.getOwnMetadata(EXTERNAL_SERVICE_SINK_METADATA_KEY, target);
}
