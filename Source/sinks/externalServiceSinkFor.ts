// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { type ExternalServiceSinkConfiguration, ExternalServiceReplay as WireReplay } from '@cratis/chronicle.contracts';
import type { ExternalServiceReplay } from './ExternalServiceReplay.js';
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

    const names = new Set<string>([sink.service.trim()]);
    const then = (sink.then ?? []).map(target => {
        if (isBlank(target.service)) throw new Error(`A further service of @externalServiceSink on '${type.name}' must be named.`);
        if (isBlank(target.upsert)) throw new Error(`The further service '${target.service}' of @externalServiceSink on '${type.name}' must name an upsert operation.`);
        if (isBlank(target.read)) throw new Error(`The further service '${target.service}' of @externalServiceSink on '${type.name}' must name a read operation.`);
        if (names.has(target.service.trim())) throw new Error(`@externalServiceSink on '${type.name}' names the service '${target.service}' more than once.`);
        names.add(target.service.trim());
        return { Service: target.service, Upsert: target.upsert, Remove: target.remove ?? '', Read: target.read };
    });

    return {
        Service: sink.service,
        Upsert: sink.upsert,
        Remove: sink.remove ?? '',
        Read: sink.read,
        Replay: toWire(sink.replay),
        Then: then
    };
}

function toWire(replay: ExternalServiceReplay | undefined): WireReplay {
    switch (replay) {
        case 'allowed': return WireReplay.Allowed;
        case 'disallowed': return WireReplay.Disallowed;
        default: return WireReplay.Derived;
    }
}

function isBlank(value: string | undefined): boolean {
    return value === undefined || value.trim().length === 0;
}
