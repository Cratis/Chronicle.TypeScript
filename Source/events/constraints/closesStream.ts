// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { decorateClassOrProperty, getTypeOrFieldMetadata } from '../../types/propertyDecoratorMetadata.js';
import type { ChronicleClassDecorator } from '../../types/standardDecoratorMetadata.js';
import { normalizeConstraintEventSequences } from './ConstraintEventSequences.js';
import type { ClosesStreamOptions } from './ClosesStreamOptions.js';

const CLASS_KEY = 'chronicle:constraint:closes-stream';

/**
 * Declares an event type that closes a stream scope after a durable append.
 * @param options - The scope, ownership name, reopening events and applicable event sequences.
 * @returns A class decorator.
 */
export function closesStream(options: ClosesStreamOptions = {}): ChronicleClassDecorator {
    const metadata: ClosesStreamOptions = {
        ...options,
        reopenedBy: [...(options.reopenedBy ?? [])],
        eventSequences: normalizeConstraintEventSequences(options.eventSequences ?? [])
    };
    return decorateClassOrProperty((target, property) => {
        if (property !== undefined) throw new TypeError('closesStream can only decorate event classes.');
        Reflect.defineMetadata(CLASS_KEY, metadata, target);
    });
}

/** Gets the closure declared for an event class, if present. */
export function getClosesStreamMetadata(type: Function): ClosesStreamOptions | undefined {
    return getTypeOrFieldMetadata<ClosesStreamOptions>(CLASS_KEY, type);
}
