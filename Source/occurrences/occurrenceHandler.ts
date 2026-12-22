// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import type { Constructor } from '@cratis/fundamentals';
import { DecoratorType } from '../types/DecoratorType.js';
import type { ChronicleClassDecorator } from '../types/standardDecoratorMetadata.js';
import { registerOccurrenceType } from './trigger.js';

const metadataKey = Symbol('chronicle:occurrenceHandler');

/**
 * Declares the trigger a class handles. This discovers the handler but does not start delivery.
 * @param triggerType - The trigger payload class.
 * @returns The occurrence handler class decorator.
 */
export function occurrenceHandler(triggerType: Constructor): ChronicleClassDecorator {
    return (type: Function, context?: ClassDecoratorContext) => {
        const register = (constructor: Function) => {
            Reflect.defineMetadata(metadataKey, triggerType, constructor);
            registerOccurrenceType(DecoratorType.OccurrenceHandler, constructor as Constructor, constructor.name);
        };
        if (context) context.addInitializer(function () { register(this); });
        else register(type);
    };
}

/** @internal Gets the trigger explicitly declared for this handler. */
export function getOccurrenceHandlerTrigger(type: Function): Constructor | undefined {
    return Reflect.getOwnMetadata(metadataKey, type);
}
