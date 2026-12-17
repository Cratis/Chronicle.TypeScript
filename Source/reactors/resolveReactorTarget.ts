// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import type { ReactorId } from './ReactorId.js';
import type { ReactorRegistration } from './ReactorRegistration.js';
import { ReactorRegistrationKind } from './ReactorRegistrationKind.js';
import { getReactorMetadata } from './reactor.js';
import { reactorEventSequenceFor } from './reactorEventSequence.js';

/** The observer and event sequence a management call addresses. */
export interface ReactorTarget {
    readonly id: string;
    readonly eventSequenceId: string;
}

function ofType(type: Constructor, sequenceOf: (type: Constructor) => string): ReactorTarget {
    const metadata = getReactorMetadata(type);
    if (!metadata) throw new Error(`'${type.name}' is not a reactor.`);
    return { id: metadata.id.value, eventSequenceId: sequenceOf(type) };
}

function ofRegistration(registration: ReactorRegistration, sequenceOf: (type: Constructor) => string): ReactorTarget {
    const eventSequenceId = registration.kind === ReactorRegistrationKind.Discovered
        ? sequenceOf(registration.type)
        : registration.definition.eventSequenceId.value;
    return { id: registration.id, eventSequenceId };
}

/**
 * Resolves the observer id and event sequence a reactor management call addresses, without mutating any state.
 * Resolution order: a decorated class, a current registration, a known artifact class, then the event log.
 * @param reactor - A reactor id, id value or decorated class.
 * @param registrations - The current registrations.
 * @param artifacts - The known reactor classes.
 * @param eventTypes - The registered event type classes.
 * @param currentStore - The name of the event store hosting the reactor.
 * @returns The target.
 */
export function resolveReactorTarget(reactor: ReactorId | string | Constructor,
    registrations: readonly ReactorRegistration[], artifacts: readonly Constructor[],
    eventTypes: readonly Constructor[], currentStore: string): ReactorTarget {
    const sequenceOf = (type: Constructor) => reactorEventSequenceFor(type, eventTypes, currentStore);
    if (typeof reactor === 'function') return ofType(reactor, sequenceOf);
    const id = typeof reactor === 'string' ? reactor : reactor.value;
    const registration = registrations.find(entry => entry.id === id);
    if (registration) return ofRegistration(registration, sequenceOf);
    const type = artifacts.find(candidate => getReactorMetadata(candidate)?.id.value === id);
    return type ? ofType(type, sequenceOf) : { id, eventSequenceId: EventSequenceId.eventLog.value };
}
