// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import type { ComplianceMetadata } from './ComplianceMetadata.js';
import { ComplianceMetadataType } from './ComplianceMetadataType.js';
import { PIINotSupportedOnEventSourceId } from './PIINotSupportedOnEventSourceId.js';
import { TypeIntrospector } from '../types/index.js';
import { ChronicleClassOrPropertyDecorator, decorateClassOrProperty, getPropertyMetadata, hasPropertyMetadata } from '../types/propertyDecoratorMetadata.js';

/** The property name this client uses everywhere for the event source identifier. */
const EVENT_SOURCE_ID_PROPERTY = 'eventSourceId';

/** Metadata key for PII decorator on properties. */
const PII_PROPERTY_METADATA_KEY = 'chronicle:compliance:pii:property';

/** Metadata key for PII decorator on types. */
const PII_TYPE_METADATA_KEY = 'chronicle:compliance:pii:type';

/** Details and optional client-side classification for @pii. */
export interface PIIOptions extends Pick<ComplianceMetadata, 'specialCategory' | 'criminal'> {
    /** Additional details about the PII. */
    readonly details?: string;
}

/**
 * Decorator that marks a property or type as containing Personal Identifiable Information (PII)
 * according to the GDPR definition. When applied to read model properties or ConceptAs types,
 * the Chronicle Kernel will encrypt the values using compliance-aware encryption.
 *
 * This decorator can be used in two ways:
 * - As a property decorator: `@pii('details') propertyName: type`
 * - As a class decorator: `@pii('details') class TypeName { }`
 *
 * @param details - Optional details text or options including client-side classification.
 * @returns A decorator function that can be applied to either properties or classes (but not both on the same target).
 *
 * @example
 * Property usage:
 * ```typescript
 * @fromEvent(EmployeeHired)
 * class Employee {
 *     @pii('Employee social security number')
 *     ssn: string = '';
 *
 *     @pii('Personal email address')
 *     email: string = '';
 * }
 * ```
 *
 * @example
 * Type usage with ConceptAs:
 * ```typescript
 * @pii('Customer email address')
 * class CustomerEmailConcept extends ConceptAs<string> {}
 * export type CustomerEmail = CustomerEmailConcept | string;
 * 
 * @fromEvent(CustomerRegistered)
 * class Customer {
 *     @field(CustomerEmailConcept)
 *     email: CustomerEmail = '';
 * }
 * ```
 */
export function pii(details?: string | PIIOptions): ChronicleClassOrPropertyDecorator {
    const options = typeof details === 'string' ? { details } : details;
    return decorateClassOrProperty((target: object | Function, propertyKey?: string | symbol) => {
        const metadata = createPIIMetadata(options);

        // Class decorator usage (for types like ConceptAs)
        if (typeof target === 'function' && propertyKey === undefined) {
            Reflect.defineMetadata(PII_TYPE_METADATA_KEY, metadata, target);
            return;
        }

        // Property decorator usage
        if (propertyKey !== undefined) {
            const key = propertyKey.toString();
            const declaringType = (target as { constructor: Function }).constructor;

            // Encrypting the event source identifier would make its own decryption key
            // unfindable - the identifier is required, in the clear, to correlate events and
            // look up the key that protects everything else. Mirrors C#'s
            // PIINotSupportedOnEventSourceId guard, which throws for the same reason when
            // [PII] is applied to an EventSourceId/EventSourceId<T> type.
            if (key === EVENT_SOURCE_ID_PROPERTY) {
                throw new PIINotSupportedOnEventSourceId(declaringType.name || 'the decorated class');
            }

            TypeIntrospector.trackProperty(declaringType, key);
            Reflect.defineMetadata(PII_PROPERTY_METADATA_KEY, metadata, target, key);
        }
    });
}

function createPIIMetadata(options: PIIOptions | undefined): ComplianceMetadata {
    const { details, specialCategory, criminal } = options ?? {};
    return {
        metadataType: ComplianceMetadataType.PII,
        details: details ?? '',
        ...(specialCategory !== undefined ? { specialCategory } : {}),
        ...(criminal !== undefined ? { criminal } : {})
    };
}

/**
 * Gets the PII compliance metadata for a property.
 * @param target - The class prototype.
 * @param propertyKey - The property name.
 * @returns The compliance metadata, or undefined if not decorated with @pii.
 */
export function getPIIMetadata(target: object, propertyKey: string): ComplianceMetadata | undefined {
    return getPropertyMetadata<ComplianceMetadata>(PII_PROPERTY_METADATA_KEY, target, propertyKey);
}

/**
 * Checks whether a property has been decorated with @pii.
 * @param target - The class prototype.
 * @param propertyKey - The property name.
 * @returns True if the property has @pii decorator; false otherwise.
 */
export function hasPIIMetadata(target: object, propertyKey: string): boolean {
    return hasPropertyMetadata(PII_PROPERTY_METADATA_KEY, target, propertyKey);
}

/**
 * Gets the PII compliance metadata for a type.
 * @param type - The type constructor.
 * @returns The compliance metadata, or undefined if not decorated with @pii.
 */
export function getTypePIIMetadata(type: Function): ComplianceMetadata | undefined {
    return Reflect.getMetadata(PII_TYPE_METADATA_KEY, type);
}

/**
 * Checks whether a type has been decorated with @pii.
 * @param type - The type constructor.
 * @returns True if the type has @pii decorator; false otherwise.
 */
export function isPII(type: Function): boolean {
    return Reflect.hasMetadata(PII_TYPE_METADATA_KEY, type);
}
