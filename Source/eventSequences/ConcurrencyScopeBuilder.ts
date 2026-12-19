// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType } from '../events/EventType.js';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { getEventSourceMetadata, getEventStreamsFor } from '../eventSources/eventSource.js';
import { EventStreamDoesNotBelongToEventSource } from '../eventSources/EventStreamDoesNotBelongToEventSource.js';
import { UnknownEventSource } from '../eventSources/UnknownEventSource.js';
import type { ConcurrencyScope } from './ConcurrencyScope.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';

/**
 * Builds a {@link ConcurrencyScope} for an append. Mirrors the .NET ConcurrencyScopeBuilder.
 * Without a sequence number the scope carries no expectation, as with a plain object literal that omits it.
 */
export class ConcurrencyScopeBuilder {
    private _sequenceNumber: bigint = EventSequenceNumber.unset.value;
    private _eventSourceId?: boolean;
    private _eventStreamType?: string;
    private _eventStreamId?: string;
    private _eventSourceType?: string;
    private readonly _eventTypes: EventType[] = [];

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
     */
    withEventType(eventType: Function | EventType): ConcurrencyScopeBuilder {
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
        return {
            sequenceNumber: this._sequenceNumber,
            ...(this._eventSourceId !== undefined ? { eventSourceId: this._eventSourceId } : {}),
            ...(this._eventStreamType !== undefined ? { eventStreamType: this._eventStreamType } : {}),
            ...(this._eventStreamId !== undefined ? { eventStreamId: this._eventStreamId } : {}),
            ...(this._eventSourceType !== undefined ? { eventSourceType: this._eventSourceType } : {}),
            ...(eventTypes.length > 0 ? { eventTypes } : {})
        };
    }
}
