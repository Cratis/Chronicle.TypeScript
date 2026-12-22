// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import type { Constructor } from '@cratis/fundamentals';
import { createDeferredSchema } from '../schemas/createDeferredSchema.js';
import type { JsonSchema } from '../schemas/JsonSchema.js';
import { JsonSchemaGenerator } from '../schemas/JsonSchemaGenerator.js';
import { DecoratorType } from '../types/DecoratorType.js';
import type { ChronicleClassDecorator } from '../types/standardDecoratorMetadata.js';
import { TypeDiscoverer } from '../types/TypeDiscoverer.js';

const metadataKey = Symbol('chronicle:trigger');

/** The identity and payload schema declared for an application trigger. */
export interface TriggerMetadata {
    readonly id: string;
    readonly schema: JsonSchema;
}

/**
 * Declares a class as a trigger payload. Occurrences are not domain events and are registered separately.
 * @param id - The stable identity of the trigger.
 * @returns The trigger class decorator.
 */
export function trigger(id: string): ChronicleClassDecorator {
    return (type: Function, context?: ClassDecoratorContext) => {
        const register = (constructor: Function) => {
            const resolve = context ? createDeferredSchema(() => constructor) : undefined;
            const metadata: TriggerMetadata = resolve
                ? { id, get schema() { return resolve().schema; } }
                : { id, schema: JsonSchemaGenerator.generate(constructor) };
            Reflect.defineMetadata(metadataKey, metadata, constructor);
            registerOccurrenceType(DecoratorType.Trigger, constructor as Constructor, id);
        };
        if (context) context.addInitializer(function () { register(this); });
        else register(type);
    };
}

/**
 * Gets a class's own trigger declaration, if present.
 * @param type - The trigger payload class.
 * @returns The trigger metadata, or undefined for a class without a declaration.
 */
export function getTriggerMetadata(type: Function): TriggerMetadata | undefined {
    return Reflect.getOwnMetadata(metadataKey, type);
}

/** @internal Retains distinct classes with the same discovery name for validation at registration. */
export function registerOccurrenceType(category: DecoratorType, type: Constructor, name: string): void {
    const discoverer = TypeDiscoverer.default;
    let key = name;
    let index = 2;
    let existing = discoverer.getTypeByDecoratorTypeAndName(category, key);
    while (existing && existing !== type) {
        key = `${name}#${index++}`;
        existing = discoverer.getTypeByDecoratorTypeAndName(category, key);
    }
    discoverer.register(category, type, key);
}
