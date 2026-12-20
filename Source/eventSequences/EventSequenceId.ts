// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Represents the unique identifier of an event sequence.
 */
export class EventSequenceId {
    /** The identifier of the default event log sequence. */
    static readonly eventLog = new EventSequenceId('event-log');

    /** The identifier of the outbox sequence for public events and event store subscriptions. */
    static readonly outbox = new EventSequenceId('outbox');

    /** The prefix of an inbox sequence, followed by the source event store name. */
    static readonly inboxPrefix = 'inbox-';

    constructor(readonly value: string) {}

    /** @inheritdoc */
    toString(): string {
        return this.value;
    }
}
