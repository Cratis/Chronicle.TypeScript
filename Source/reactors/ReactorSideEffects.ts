// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { hasEventType } from '../events/eventTypeDecorator.js';
import { getEventSourceTypeFor } from '../events/eventSourceTypeDecorator.js';
import { getDeclaredEventStreamTypeFor } from '../events/eventStreamTypeDecorator.js';
import type { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import { EventSequence } from '../eventSequences/EventSequence.js';
import type { IEventLog } from '../eventSequences/IEventLog.js';
import type { EventContext } from '../events/EventContext.js';
import type { AppendResult } from '../eventSequences/AppendResult.js';
import type { ConcurrencyViolation } from '../eventSequences/ConcurrencyViolation.js';
import { appendManyGuardedBy } from '../readModels/decisionReads/appendManyGuardedBy.js';
import { EventsWithDecisionReads } from '../readModels/decisionReads/EventsWithDecisionReads.js';
import { keysForReturnedEvents, type ReactorEffectKeying } from './ReactorEffectKeys.js';
import type { ReactorResultHandler } from './ReactorResultHandler.js';

/**
 * Represents the outcome of appending a reactor handler's returned side-effect events.
 */
export interface ReactorSideEffectResult {
    /** Whether every side-effect event appended successfully. */
    readonly isSuccess: boolean;

    /** Constraint violation, concurrency violation, and error messages from failed appends. */
    readonly errors: string[];
}

const noSideEffects: ReactorSideEffectResult = { isSuccess: true, errors: [] };

/**
 * Dispatch to the optional application hook first, preserving the SDK event append when it declines.
 * With a delivery, returned events are keyed per delivery and position.
 */
export async function dispatchReactorSideEffects(eventLog: IEventLog, result: unknown, context: EventContext,
    reactorType: Function, eventStore: string, namespace: string, handler?: ReactorResultHandler, keying?: ReactorEffectKeying): Promise<void> {
    if (await handler?.(result, context, reactorType, eventStore, namespace)) return;
    const appended = result instanceof EventsWithDecisionReads
        ? await appendReactorSideEffectsGuardedBy(eventLog, result, keying)
        : await appendNormalizedSideEffects(eventLog, normalizeReactorSideEffects(result, context.eventSourceId,
            context.eventStreamType ?? 'Default', context.eventStreamId ?? context.eventSourceId,
            getEventSourceTypeFor(reactorType), getDeclaredEventStreamTypeFor(reactorType)), result, keying);
    if (!appended.isSuccess) throw new Error(`Reactor side effect failed to append: ${appended.errors.join('; ')}`);
}

/**
 * Determines whether a value is shaped like an {@link EventForEventSourceId} — a plain object
 * carrying its own `eventSourceId` and `event` — rather than an event object returned directly.
 */
function isEventForEventSourceId(value: unknown): value is EventForEventSourceId {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const candidate = value as Record<string, unknown>;
    return typeof candidate.eventSourceId === 'string' &&
        typeof candidate.event === 'object' && candidate.event !== null &&
        hasEventType((candidate.event as object).constructor as Function);
}

/**
 * Appends returned side effects without delivery metadata in a single atomic `AppendMany` call.
 * @param eventLog - The {@link IEventLog} to append the side effects to.
 * @param handlerResult - Whatever the reactor handler method returned: `undefined`/`void`, a
 * single event object, an array of events, a single {@link EventForEventSourceId}, an array of
 * them, or a mix of bare events and {@link EventForEventSourceId} entries.
 * @param triggeringEventSourceId - The event source id of the event that triggered the reactor,
 * used as the target for bare event returns.
 * @param triggeringEventStreamType - The event stream type of the triggering event, used for bare
 * event returns.
 * @param triggeringEventStreamId - The event stream identifier of the triggering event, used for
 * bare event returns.
 * @param reactorEventSourceType - Non-empty reactor source type metadata for bare event returns.
 * @param reactorEventStreamType - Non-empty declared reactor stream type metadata for bare event returns,
 * overriding the triggering stream type. Omitted metadata preserves the triggering stream type.
 * @returns The outcome of the append. Each {@link EventForEventSourceId} entry keeps its own
 * target metadata; bare events use the triggering target with the reactor's declared types.
 */
export async function appendReactorSideEffects(
    eventLog: IEventLog,
    handlerResult: unknown,
    triggeringEventSourceId: string,
    triggeringEventStreamType: string,
    triggeringEventStreamId: string,
    reactorEventSourceType?: string,
    reactorEventStreamType?: string
): Promise<ReactorSideEffectResult> {
    if (handlerResult === undefined || handlerResult === null) {
        return noSideEffects;
    }

    const events = normalizeReactorSideEffects(handlerResult, triggeringEventSourceId,
        triggeringEventStreamType, triggeringEventStreamId, reactorEventSourceType, reactorEventStreamType);
    return appendNormalizedSideEffects(eventLog, events, handlerResult);
}

async function appendNormalizedSideEffects(eventLog: IEventLog, events: EventForEventSourceId[], handlerResult: unknown,
    keying?: ReactorEffectKeying): Promise<ReactorSideEffectResult> {
    if (events.length === 0) return noSideEffects;
    const keys = keying && await keysForReturnedEvents(eventLog, keying, events.length);
    if (!keys) return summarizeAppends(await eventLog.appendMany(events), events.length);
    if (Array.isArray(handlerResult) || isEventForEventSourceId(handlerResult)) return appendKeyedBatch(eventLog, events, keys);
    return summarizeAppends([await appendKeyedEvent(eventLog, events[0], keys[0])], 1);
}

function summarizeAppends(results: AppendResult[], eventCount: number): ReactorSideEffectResult {
    const failedResults = results.filter(result => !result.isSuccess);
    return { isSuccess: failedResults.length === 0, errors: describeFailedAppends(failedResults, eventCount) };
}

function appendKeyedEvent(eventLog: IEventLog, entry: EventForEventSourceId, key: string): Promise<AppendResult> {
    return eventLog.appendOnce(entry.eventSourceId, entry.event, key, {
        sourceType: entry.eventSourceType,
        streamType: entry.eventStreamType,
        streamId: entry.eventStreamId,
        subject: entry.subject
    });
}

async function appendKeyedBatch(eventLog: IEventLog, events: EventForEventSourceId[], keys: readonly string[]): Promise<ReactorSideEffectResult> {
    if (!(eventLog instanceof EventSequence)) throw new Error('Keyed reactor batches require a Chronicle event sequence.');
    const appended = await eventLog.appendManyGuardedOnce(events, keys, new Map());
    if (appended.isSuccess) return noSideEffects;
    const failedResults = appended.results.filter(result => !result.isSuccess);
    return { isSuccess: false, errors: describeFailedAppends(failedResults, events.length) };
}

/**
 * Appends the events of an {@link EventsWithDecisionReads} reactor result in one request guarded by its decision reads.
 * A read that is unprotected, stale after a reconnect or from another event log throws, as a detached guarded append does.
 */
async function appendReactorSideEffectsGuardedBy(eventLog: IEventLog, result: EventsWithDecisionReads,
    keying: ReactorEffectKeying | undefined): Promise<ReactorSideEffectResult> {
    if (result.events.length === 0) return noSideEffects;
    const keys = await keysForReturnedEvents(eventLog, keying, result.events.length, true);
    const appended = await appendManyGuardedBy(eventLog, [...result.events], result.guardedBy, keys);
    if (appended.isSuccess) return noSideEffects;
    const failedResults = appended.results.filter(appendResult => !appendResult.isSuccess);
    const errors = failedResults.length > 0
        ? describeFailedAppends(failedResults, result.events.length)
        : appended.concurrencyViolations.map(describeConcurrencyViolation);
    return { isSuccess: false, errors };
}

function describeFailedAppends(failedResults: AppendResult[], eventCount: number): string[] {
    const reasonsPerFailure = failedResults.map(({ constraintViolations, errors: appendErrors, concurrencyViolation }) => {
        const messages = [
            ...constraintViolations.map(violation => violation.message),
            ...appendErrors.map(error => error.message)
        ].filter(message => typeof message === 'string' && message.trim() !== '');
        if (concurrencyViolation) messages.push(describeConcurrencyViolation(concurrencyViolation));
        return messages;
    });
    const errors = reasonsPerFailure.flat();
    const withoutReason = reasonsPerFailure.filter(messages => messages.length === 0).length;
    if (withoutReason > 0) {
        errors.push(`${withoutReason} of ${eventCount} side-effect event(s) were rejected without a reported reason.`);
    }
    return errors;
}

function describeConcurrencyViolation({ eventSourceId, expectedSequenceNumber, actualSequenceNumber }: ConcurrencyViolation): string {
    return `Concurrency conflict for event source '${eventSourceId}': ` +
        `expected sequence number ${expectedSequenceNumber}, actual sequence number ${actualSequenceNumber}.`;
}

/** Production return-shape normalization; unknown values are ignored by production dispatch. */
export function normalizeReactorSideEffects(handlerResult: unknown, triggeringEventSourceId: string,
    triggeringEventStreamType: string, triggeringEventStreamId: string,
    reactorEventSourceType?: string, reactorEventStreamType?: string): EventForEventSourceId[] {
    const items = Array.isArray(handlerResult) ? handlerResult : [handlerResult];
    const events: EventForEventSourceId[] = [];

    for (const item of items) {
        if (isEventForEventSourceId(item)) {
            events.push(item);
        } else if (typeof item === 'object' && item !== null && hasEventType(item.constructor as Function)) {
            events.push({
                eventSourceId: triggeringEventSourceId,
                event: item,
                eventStreamType: reactorEventStreamType || triggeringEventStreamType,
                ...(reactorEventSourceType ? { eventSourceType: reactorEventSourceType } : {}),
                eventStreamId: triggeringEventStreamId,
                subject: triggeringEventSourceId
            });
        }
        // Anything else — undefined array entries, plain objects that are neither a registered
        // event type nor EventForEventSourceId-shaped — is not a recognized side-effect and is
        // silently ignored, the same as a handler that returns Task/void.
    }

    return events;
}
