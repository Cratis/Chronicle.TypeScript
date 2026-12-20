// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { TypeIntrospector } from '../../types/index.js';
import { decorateModelBoundProperty } from '../../types/modelBoundProperty.js';
import { ChroniclePropertyDecorator, getPropertyMetadata } from '../../types/propertyDecoratorMetadata.js';

/** Options for mapping a property from a template. */
export interface SetFromTemplateOptions {
    /** Only assign the property while it has no value yet. */
    readonly setOnce?: boolean;
}

/** Metadata stored by the setFromTemplate property decorator. */
export interface SetFromTemplateMetadata extends SetFromTemplateOptions {
    /** The event constructor associated with the mapping. */
    readonly eventType: Function;
    /** Template text without the outer backticks. */
    readonly template: string;
}

const METADATA_KEY = 'chronicle:projection:setFromTemplate';

/**
 * Sets a string property to text with `${...}` event-value interpolations.
 * @param eventType - The event constructor.
 * @param template - Template text without the outer backticks.
 * @param options - Optional settings for the mapping.
 * @returns A property decorator.
 */
export function setFromTemplate(eventType: Function, template: string, options?: SetFromTemplateOptions): ChroniclePropertyDecorator {
    return decorateModelBoundProperty((target: object, propertyKey: string | symbol) => {
        const key = propertyKey.toString();
        TypeIntrospector.trackProperty((target as { constructor: Function }).constructor, key);
        const existing: SetFromTemplateMetadata[] = Reflect.getMetadata(METADATA_KEY, target, key) ?? [];
        const mapping = { eventType, template, ...(options?.setOnce === true ? { setOnce: true } : {}) };
        Reflect.defineMetadata(METADATA_KEY, [...existing, mapping], target, key);
    });
}

/**
 * Retrieves the template mappings declared on a property.
 * @param target - The class prototype.
 * @param propertyKey - The property name.
 * @returns The template mappings.
 */
export function getSetFromTemplateMetadata(target: object, propertyKey: string): SetFromTemplateMetadata[] {
    return getPropertyMetadata<SetFromTemplateMetadata[]>(METADATA_KEY, target, propertyKey) ?? [];
}
