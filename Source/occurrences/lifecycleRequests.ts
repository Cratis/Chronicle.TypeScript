// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceIngressStatus, type RecordLifecycleOccurrenceRequest } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { ensureCommandResponse } from '../connection/callResults.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import { occurrencesCapability, type OccurrencesConnection } from './Occurrences.js';
import { OccurrencesNotSupported } from './OccurrencesNotSupported.js';
import { TriggerNotValid } from './TriggerNotValid.js';
import { abandoned, unlessAborted } from './unlessAborted.js';

/** @internal Checks the lifecycle contract before registration or recording starts. */
export async function requireLifecycleSupport(connection: OccurrencesConnection, signal: AbortSignal, registering = false): Promise<void> {
    signal.throwIfAborted();
    const client = connection.occurrences;
    if (!client.recordLifecycleOccurrence) throw new OccurrencesNotSupported();
    if (registering && !client.registerTriggers) throw new OccurrencesNotSupported();
    const supported = await unlessAborted(connection.hasKernelCapability(occurrencesCapability), signal);
    signal.throwIfAborted();
    if (!supported) throw new OccurrencesNotSupported();
}

/** @internal Records a durable lifecycle occurrence and rejects any non-acceptance. */
export async function recordLifecycle(connection: OccurrencesConnection, request: RecordLifecycleOccurrenceRequest, signal: AbortSignal) {
    await requireLifecycleSupport(connection, signal);
    signal.throwIfAborted();
    const client = connection.occurrences;
    if (!client.recordLifecycleOccurrence) throw new OccurrencesNotSupported();
    try {
        const reply = await unlessAborted(client.recordLifecycleOccurrence(request, { signal }), signal);
        if (reply === abandoned) throw signal.reason;
        const result = ensureCommandResponse('Occurrences.RecordLifecycleOccurrence', reply);
        if (!acceptedLifecycleStatus(result?.Status)) throw new TriggerNotValid(`Lifecycle recording was refused: ${result?.Status}.`);
        return result;
    } catch (error) {
        throw toLifecycleError(error);
    }
}

/** @internal Observes shutdown state (not just wake signals) in the scope in which it was recorded. */
export async function* observeLifecycle(connection: OccurrencesConnection, eventStore: string, scope: OccurrenceDeliveryScope, signal: AbortSignal) {
    signal.throwIfAborted();
    try {
        yield* connection.occurrences.observeOccurrences({
            EventStore: eventStore, Namespace: scope.namespace ?? '', ApplicationScope: scope.applicationScope,
            Trigger: 'shutdown', WakeOnly: false
        }, { signal });
    } catch (error) {
        throw toLifecycleError(error);
    }
}

function acceptedLifecycleStatus(status: OccurrenceIngressStatus | undefined): boolean {
    return status === OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_Recorded ||
        status === OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_AlreadyRecorded;
}

function toLifecycleError(error: unknown): unknown {
    return error instanceof ClientError && error.code === Status.UNIMPLEMENTED ? new OccurrencesNotSupported() : error;
}
