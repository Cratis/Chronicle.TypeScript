// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType } from '../events/EventType.js';
import { getEventTypeFor, hasEventType } from '../events/eventTypeDecorator.js';
import { getEventSourceMetadata, getEventStreamsFor } from '../eventSources/eventSource.js';
import { EventStreamDoesNotBelongToEventSource } from '../eventSources/EventStreamDoesNotBelongToEventSource.js';
import { UnknownEventSource } from '../eventSources/UnknownEventSource.js';
import type { ConcurrencyScope } from './ConcurrencyScope.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';

// An enumerable symbol property travels with spread copies (like a .NET record `with`) but never reaches the wire,
// which only reads the named fields.
const definitionKey = Symbol('ConcurrencyScope.definition');
type LinkedScope = ConcurrencyScope & { [definitionKey]?: Function };

const link = (scope: ConcurrencyScope, definition: Function): void => {
    // A plain property, so Object.assign and spreading onto an existing scope keep working.
    (scope as LinkedScope)[definitionKey] = definition;
};

/**
 * Gets the event source definition a scope was built for with {@link ConcurrencyScopeBuilder.forEventSource}.
 * @param scope - The concurrency scope.
 * @returns The class decorated with `@eventSource`, or undefined when the scope was not built for one.
 */
export function getConcurrencyScopeDefinition(scope: ConcurrencyScope): Function | undefined {
    return (scope as LinkedScope)[definitionKey];
}

/**
 * Copies a concurrency scope, keeping the event source definition it was built for.
 * @param scope - The concurrency scope.
 * @returns An independent copy that validates like the original.
 */
export function copyConcurrencyScope(scope: ConcurrencyScope): ConcurrencyScope {
    const copy: ConcurrencyScope = { ...scope, ...(scope.eventTypes ? { eventTypes: [...scope.eventTypes] } : {}) };
    const definition = getConcurrencyScopeDefinition(scope);
    if (definition && getConcurrencyScopeDefinition(copy) !== definition) link(copy, definition);
    return copy;
}

/**
 * Gets the event stream type a scope narrows to, treating wildcards ('' and 'All') as no narrowing, as .NET does.
 * @param eventStreamType - The scope's event stream type.
 * @returns The stream type, or undefined when it does not narrow.
 */
export function narrowingEventStreamType(eventStreamType: string | undefined): string | undefined {
    return eventStreamType === undefined || eventStreamType === '' || eventStreamType === 'All' ? undefined : eventStreamType;
}

const narrowingEventStreamId = (value: string | undefined) => value === undefined || value === '' || value === 'Default' ? undefined : value;
const narrowingEventSourceType = (value: string | undefined) => value === undefined || value === '' || value === 'Default' ? undefined : value;

/**
 * Builds a {@link ConcurrencyScope} for an append. Mirrors the .NET ConcurrencyScopeBuilder.
 * A narrowed scope without a sequence number expects no matching event, as .NET does for an incomplete scope.
 * A builder that narrows nothing and sets no sequence number builds a scope that carries no expectation.
 */
export class ConcurrencyScopeBuilder {
    private _sequenceNumber: bigint = EventSequenceNumber.unset.value;
    private _eventSourceId?: boolean;
    private _eventStreamType?: string;
    private _eventStreamId?: string;
    private _eventSourceType?: string;
    private readonly _eventTypes: EventType[] = [];
    private _definition?: Function;

    /**
     * Sets the expected sequence number: the append is refused if an event matching the scope was appended after it.
     * @param sequenceNumber - The expected sequence number.
     * @returns The builder for continuation.
     */
    withSequenceNumber(sequenceNumber: EventSequenceNumber | bigint): ConcurrencyScopeBuilder {
        this._sequenceNumber = typeof sequenceNumber === 'bigint' ? sequenceNumber : sequenceNumber.value;
        return this;
    }

    /**
     * Expects no event matching the scope to exist yet, so the append is refused if one appeared in the meantime.
     * This is how "only one writer may open this partition" is expressed for a single append.
     * @returns The builder for continuation.
     */
    expectingNoMatchingEvent(): ConcurrencyScopeBuilder {
        this._sequenceNumber = EventSequenceNumber.beforeFirst.value;
        return this;
    }

    /**
     * Narrows the scope to the event source identifier of the append.
     * @returns The builder for continuation.
     */
    withEventSourceId(): ConcurrencyScopeBuilder {
        this._eventSourceId = true;
        return this;
    }

    /**
     * Narrows the scope to an event stream type.
     * @param eventStreamType - The event stream type.
     * @returns The builder for continuation.
     */
    withEventStreamType(eventStreamType: string): ConcurrencyScopeBuilder {
        this._eventStreamType = eventStreamType;
        return this;
    }

    /**
     * Narrows the scope to an event stream identifier.
     * @param eventStreamId - The event stream identifier.
     * @returns The builder for continuation.
     */
    withEventStreamId(eventStreamId: string): ConcurrencyScopeBuilder {
        this._eventStreamId = eventStreamId;
        return this;
    }

    /**
     * Narrows the scope to an event source type.
     * @param eventSourceType - The event source type.
     * @returns The builder for continuation.
     */
    withEventSourceType(eventSourceType: string): ConcurrencyScopeBuilder {
        this._eventSourceType = eventSourceType;
        return this;
    }

    /**
     * Narrows the scope to an event source definition and optionally one of its streams.
     * @param eventSource - The class decorated with `@eventSource`.
     * @param stream - Optional name of a stream declared by the event source.
     * @param streamId - Optional event stream identifier within the stream.
     * @returns The builder for continuation.
     * @throws UnknownEventSource when the class is not decorated with `@eventSource`.
     * @throws EventStreamDoesNotBelongToEventSource when the event source does not declare the stream.
     */
    forEventSource(eventSource: Function, stream?: string, streamId?: string): ConcurrencyScopeBuilder {
        const metadata = getEventSourceMetadata(eventSource);
        if (!metadata) throw new UnknownEventSource(eventSource.name);
        this._eventSourceType = metadata.name;
        this._definition = eventSource;
        if (stream !== undefined) {
            if (!getEventStreamsFor(eventSource).some(declared => declared.name === stream)) {
                throw new EventStreamDoesNotBelongToEventSource(metadata.name, stream);
            }
            this._eventStreamType = stream;
        }
        if (streamId !== undefined) this._eventStreamId = streamId;
        return this;
    }

    /**
     * Narrows the scope to an event type.
     * @param eventType - The class decorated with `@eventType`, or the event type.
     * @returns The builder for continuation.
     * @throws Error when the class is not decorated with `@eventType`.
     */
    withEventType(eventType: Function | EventType): ConcurrencyScopeBuilder {
        if (!(eventType instanceof EventType) && !hasEventType(eventType)) {
            throw new Error(`Event type '${eventType.name}' is not decorated with @eventType().`);
        }
        this._eventTypes.push(eventType instanceof EventType ? eventType : getEventTypeFor(eventType));
        return this;
    }

    /**
     * Narrows the scope to several event types.
     * @param eventTypes - The classes decorated with `@eventType`, or the event types.
     * @returns The builder for continuation.
     */
    withEventTypes(eventTypes: Iterable<Function | EventType>): ConcurrencyScopeBuilder {
        for (const eventType of eventTypes) this.withEventType(eventType);
        return this;
    }

    /**
     * Builds the concurrency scope. Repeated event types are kept once.
     * @returns The concurrency scope.
     */
    build(): ConcurrencyScope {
        const eventTypes = [...new Map(this._eventTypes.map(eventType => [eventType.toString(), eventType])).values()];
        // Wildcards narrow nothing, as in .NET ReadProtectionPredicate.Normalize.
        const narrowed = this._eventSourceId !== undefined || narrowingEventStreamType(this._eventStreamType) !== undefined ||
            narrowingEventStreamId(this._eventStreamId) !== undefined || narrowingEventSourceType(this._eventSourceType) !== undefined ||
            eventTypes.length > 0;
        const sequenceNumber = narrowed && this._sequenceNumber === EventSequenceNumber.unset.value
            ? EventSequenceNumber.beforeFirst.value
            : this._sequenceNumber;
        const scope: ConcurrencyScope = {
            sequenceNumber,
            ...(this._eventSourceId !== undefined ? { eventSourceId: this._eventSourceId } : {}),
            ...(this._eventStreamType !== undefined ? { eventStreamType: this._eventStreamType } : {}),
            ...(this._eventStreamId !== undefined ? { eventStreamId: this._eventStreamId } : {}),
            ...(this._eventSourceType !== undefined ? { eventSourceType: this._eventSourceType } : {}),
            ...(eventTypes.length > 0 ? { eventTypes } : {})
        };
        if (this._definition) link(scope, this._definition);
        return scope;
    }
}
