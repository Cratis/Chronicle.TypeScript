// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { getEventTypeFor } from '../eventTypeDecorator.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import type { ClosesStreamCapture } from './ClosesStreamCapture.js';
import { ConstraintEventSequence, normalizeConstraintEventSequences } from './ConstraintEventSequences.js';
import { IConstraintBuilder } from './IConstraintBuilder.js';
import { IUniqueConstraintBuilder } from './IUniqueConstraintBuilder.js';
import { UniqueConstraintBuilder, UniqueConstraintCapture } from './UniqueConstraintBuilder.js';

/** Represents the captured scope for a constraint. */
export interface ConstraintScopeCapture {
    perEventSourceType: boolean;
    perEventStreamType: boolean;
    perEventStreamId: boolean;
}

/** Represents the captured definition of a unique event type constraint. */
export interface UniqueEventTypeCapture {
    eventTypeId: string;
    eventTypeIds?: string[];
    removedWithEventTypeIds?: string[];
    message?: string;
    name?: string;
}

/** Represents the full captured definition of a constraint. */
export interface ConstraintCapture {
    name: string;
    scope: ConstraintScopeCapture;
    uniqueConstraint?: UniqueConstraintCapture;
    uniqueEventType?: UniqueEventTypeCapture;
    closesStream?: ClosesStreamCapture;
    /** Identifiers of the event sequences the constraint applies to; empty or omitted means every event sequence. */
    eventSequences?: string[];
}

/**
 * Implements {@link IConstraintBuilder}, capturing the constraint definition
 * for later serialization and registration with the Kernel.
 */
export class ConstraintBuilder implements IConstraintBuilder {
    readonly capture: ConstraintCapture;
    private _uniqueBuilder?: UniqueConstraintBuilder;

    constructor(name: string) {
        this.capture = {
            name,
            scope: { perEventSourceType: false, perEventStreamType: false, perEventStreamId: false }
        };
    }

    /** @inheritdoc */
    perEventSourceType(): IConstraintBuilder {
        this.capture.scope.perEventSourceType = true;
        return this;
    }

    /** @inheritdoc */
    perEventStreamType(): IConstraintBuilder {
        this.capture.scope.perEventStreamType = true;
        return this;
    }

    /** @inheritdoc */
    perEventStreamId(): IConstraintBuilder {
        this.capture.scope.perEventStreamId = true;
        return this;
    }

    /** @inheritdoc */
    forEventSequences(...eventSequenceIds: ConstraintEventSequence[]): IConstraintBuilder {
        const eventSequences = normalizeConstraintEventSequences([...(this.capture.eventSequences ?? []), ...eventSequenceIds]);
        if (eventSequences.length > 0) this.capture.eventSequences = eventSequences;
        return this;
    }

    /** @inheritdoc */
    forEventLog(): IConstraintBuilder {
        return this.forEventSequences(EventSequenceId.eventLog);
    }

    /** @inheritdoc */
    unique(callback: (builder: IUniqueConstraintBuilder) => void): IConstraintBuilder {
        const uniqueCapture: UniqueConstraintCapture = {
            eventDefinitions: [],
            ignoreCasing: false
        };
        this.capture.uniqueConstraint = uniqueCapture;
        this._uniqueBuilder = new UniqueConstraintBuilder(uniqueCapture);
        callback(this._uniqueBuilder);
        return this;
    }

    /** @inheritdoc */
    uniqueFor(eventType: Function, message?: string, name?: string): IConstraintBuilder {
        const et = getEventTypeFor(eventType);
        this.capture.uniqueEventType = {
            eventTypeId: et.id.value,
            message,
            name
        };
        return this;
    }
}
