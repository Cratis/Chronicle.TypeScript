// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { TypeIntrospector } from '../types/index.js';
import { ChroniclePropertyDecorator, decorateProperty, getPropertyMetadata } from '../types/propertyDecoratorMetadata.js';
import { encodeEventPropertyDefault } from './eventPropertyDefault.js';

const EVENT_PROPERTY_OPTIONS = 'chronicle:jsonSchemaProperty:options';

/** Declares how an event member participates in in-place schema evolution. */
export interface JsonSchemaPropertyOptions {
    /** Whether an absent value stays null instead of being replaced by a type default. */
    readonly nullable?: boolean;
    /** A non-null JSON value, or an event member value serializable to JSON (such as a Guid, Date or concept). */
    readonly default?: string | number | boolean | null | object;
}

/** Enumerates options on this class, including those inherited from a base class. */
export function declaredEventPropertyOptions(target: Function): [string, JsonSchemaPropertyOptions][] {
    return TypeIntrospector.getTrackedProperties(target).flatMap(member => {
        const options = getPropertyMetadata<JsonSchemaPropertyOptions>(EVENT_PROPERTY_OPTIONS, target.prototype, member);
        return options ? [[member, options]] : [];
    });
}

/**
 * Decorates a class property so its runtime type metadata can be used for JSON schema generation.
 * @param options - Optional event member evolution declarations.
 * @returns A property decorator.
 */
export function jsonSchemaProperty(options?: JsonSchemaPropertyOptions): ChroniclePropertyDecorator {
    return decorateProperty((target: object, propertyKey: string | symbol) => {
        const type = target.constructor;
        const member = propertyKey.toString();
        if (!options || (!Object.hasOwn(options, 'nullable') && !Object.hasOwn(options, 'default'))) {
            TypeIntrospector.trackProperty(type, member);
            return;
        }
        TypeIntrospector.trackPropertyInPlace(type, member);

        // The standard transform gives us a metadata object rather than the owning constructor.
        // Validate at schema resolution in that case, when the class name is available.
        if (typeof type === 'function' && Object.hasOwn(options, 'default')) {
            encodeEventPropertyDefault(type, member, options.default);
        }
        Reflect.defineMetadata(EVENT_PROPERTY_OPTIONS, { ...options }, target, member);
    });
}

/**
 * Gets all tracked schema properties for a type.
 * @param target - The class constructor to inspect.
 * @returns The tracked property names.
 */
export function getTrackedJsonSchemaProperties(target: Function): string[] {
    return TypeIntrospector.getTrackedProperties(target);
}
