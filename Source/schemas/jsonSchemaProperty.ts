// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { TypeIntrospector } from '../types/index.js';
import { ChroniclePropertyDecorator, decorateProperty, getPropertyMetadata } from '../types/propertyDecoratorMetadata.js';
import { encodeEventPropertyDefault, requireEventPropertyDefault, type EncodedEventPropertyDefault } from './eventPropertyDefault.js';

const EVENT_PROPERTY_OPTIONS = 'chronicle:jsonSchemaProperty:options';

/** Declares how an event member participates in in-place schema evolution. */
export interface JsonSchemaPropertyOptions {
    /** Whether an absent value stays null instead of being replaced by a type default. */
    readonly nullable?: boolean;
    /** A non-null JSON value, or an event member value serializable to JSON (such as a Guid, Date or concept). */
    readonly default?: string | number | boolean | object;
}

/** The options of a member, with its default encoded when the member was declared. */
export interface DeclaredEventPropertyOptions {
    readonly nullable: boolean;
    readonly default?: EncodedEventPropertyDefault;
}

/** Enumerates options on this class, including those inherited from a base class. */
export function declaredEventPropertyOptions(target: Function): [string, DeclaredEventPropertyOptions][] {
    return TypeIntrospector.getTrackedProperties(target).flatMap(member => {
        const options = getPropertyMetadata<DeclaredEventPropertyOptions>(EVENT_PROPERTY_OPTIONS, target.prototype, member);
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

        // Encode now: the value can be an object that changes before the event type is registered.
        const encoded = Object.hasOwn(options, 'default') ? encodeEventPropertyDefault(options.default) : undefined;
        // The standard transform gives us a metadata object rather than the owning constructor.
        // Report a problem at schema resolution in that case, when the class name is available.
        if (encoded && typeof type === 'function') requireEventPropertyDefault(type, member, encoded);
        const declared: DeclaredEventPropertyOptions = { nullable: options.nullable === true, ...(encoded ? { default: encoded } : {}) };
        Reflect.defineMetadata(EVENT_PROPERTY_OPTIONS, declared, target, member);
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
