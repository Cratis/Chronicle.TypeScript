// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { type ExternalServiceSinkConfiguration, ExternalServiceReplay as WireReplay } from '@cratis/chronicle.contracts';
import { getExternalServiceSink } from './externalServiceSinkDecorator.js';

/**
 * Resolves and validates the external service sink of a projection or reducer's read model type.
 * @param type - The read model type.
 * @returns The sink configuration, or undefined when the read model is not stored in an external service.
 * @throws {Error} The declaration is incomplete.
 */
export function externalServiceSinkFor(type?: Function): ExternalServiceSinkConfiguration | undefined {
    if (!type) return undefined;
    const sink = getExternalServiceSink(type);
    if (sink === undefined) return undefined;

    if (isBlank(sink.service)) throw new Error(`@externalServiceSink on '${type.name}' must name the external service.`);
    if (isBlank(sink.upsert)) throw new Error(`@externalServiceSink on '${type.name}' must name an upsert operation.`);
    if (isBlank(sink.read)) {
        throw new Error(`@externalServiceSink on '${type.name}' must name a read operation: the previous state is read back from the external service.`);
    }

    return {
        Service: sink.service,
        Upsert: sink.upsert,
        Remove: sink.remove ?? '',
        Read: sink.read,
        Replay: sink.replay === 'disallowed' ? WireReplay.Disallowed : WireReplay.Allowed
    };
}

function isBlank(value: string | undefined): boolean {
    return value === undefined || value.trim().length === 0;
}
