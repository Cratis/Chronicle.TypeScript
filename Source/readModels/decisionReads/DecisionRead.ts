// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import type { IDecisionRead } from './IDecisionRead.js';

/** A present or absent read model, optionally backed by a decision guard. */
export class DecisionRead<T> implements IDecisionRead {
    readonly isProtected: boolean;
    readonly eventStore: string;
    readonly namespace: string;
    readonly eventSequenceId = EventSequenceId.eventLog.value;

    protected constructor(
        readonly readModelType: Constructor<T>,
        readonly key: string,
        readonly instance: T | null,
        target?: { eventStore: string; namespace: string }
    ) {
        this.isProtected = target !== undefined;
        this.eventStore = target?.eventStore ?? '';
        this.namespace = target?.namespace ?? '';
        Object.freeze(this);
    }

    /** Whether the model existed when read. */
    get exists(): boolean {
        return this.instance !== null;
    }

    /** Wraps a model from an ordinary read; the result cannot guard an append. */
    static unprotected<T>(type: Constructor<T>, key: string, instance: T | null): DecisionRead<T> {
        return new DecisionRead(type, key, instance);
    }
}
