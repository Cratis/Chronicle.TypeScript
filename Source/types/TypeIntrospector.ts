// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { Constructor, Fields } from '@cratis/fundamentals';
import { getStandardMetadata } from './standardDecoratorMetadata.js';

/** Metadata key for tracked schema properties on a target type. */
const TRACKED_PROPERTIES_METADATA_KEY = 'chronicle:typeIntrospection:properties';

/** Metadata key for properties that are tracked without changing where they come among the members. */
const POSITION_KEEPING_PROPERTIES_METADATA_KEY = 'chronicle:typeIntrospection:positionKeepingProperties';

/**
 * Provides reflection-based type introspection utilities for decorated Chronicle artifacts.
 */
export class TypeIntrospector {
    /**
     * Tracks a property name on a type so it can be included in reflection-based introspection.
     * @param target - The class constructor to track the property for.
     * @param propertyName - The property name to track.
     */
    static trackProperty(target: Function, propertyName: string): void {
        this.track(TRACKED_PROPERTIES_METADATA_KEY, target, propertyName);
    }

    /**
     * Tracks a property name without moving it ahead of the other members of the type.
     *
     * Properties tracked with {@link trackProperty} come first, and that order is part of the schemas already
     * stored for released decorators. Kernels compare the order of `required`, so a decorator meant for a property
     * of an already registered event type must leave the property where its declaration put it.
     * @param target - The class constructor to track the property for.
     * @param propertyName - The property name to track.
     */
    static trackPropertyInPlace(target: Function, propertyName: string): void {
        this.track(POSITION_KEEPING_PROPERTIES_METADATA_KEY, target, propertyName);
    }

    /**
     * Gets all tracked properties for a type.
     * @param target - The class constructor to inspect.
     * @returns The tracked property names.
     */
    static getTrackedProperties(target: Function): string[] {
        return [...new Set([
            ...this.getTracked(TRACKED_PROPERTIES_METADATA_KEY, target),
            ...this.getTracked(POSITION_KEEPING_PROPERTIES_METADATA_KEY, target)
        ])];
    }

    /**
     * Gets members and their runtime types for a class.
     * Members are discovered from explicit `@field` decorators, tracked properties, the
     * properties present on a default-constructed instance, and constructor parameters.
     *
     * `@field` declarations are the authoritative source: they carry the exact declared
     * type (including `ConceptAs` types) regardless of whether the property has an
     * initializer, so event types — whose properties are typically declared with definite
     * assignment (`prop!: T`) and no default value — resolve their schema just like read
     * models. Default-value and `design:type` resolution remain as fallbacks for plain
     * classes that don't use `@field`, and keep working even under esbuild/tsx, which does
     * not emit decorator metadata ('design:type'/'design:paramtypes').
     * @param target - The class constructor to inspect.
     * @returns A map of member name to runtime type.
     */
    static getMembers(target: Function): Map<string, Function | undefined> {
        const members = new Map<string, Function | undefined>();
        const defaultValues = this.tryGetDefaultPropertyValues(target);
        const fieldTypes = this.getFieldTypes(target);

        const propertyNames = new Set<string>([
            ...this.getTracked(TRACKED_PROPERTIES_METADATA_KEY, target),
            ...fieldTypes.keys(),
            ...Object.keys(defaultValues)
        ]);

        for (const property of propertyNames) {
            let runtimeType = this.getDeclaredType(target, property, fieldTypes);
            if (!runtimeType || runtimeType === Object) {
                runtimeType = this.getRuntimeTypeFromValue(defaultValues[property]) ?? runtimeType;
            }

            members.set(property, runtimeType);
        }

        const constructorParameterNames = this.getConstructorParameterNames(target);
        const constructorParameterTypes = Reflect.getMetadata('design:paramtypes', target) as Function[] | undefined ?? [];

        for (let index = 0; index < constructorParameterNames.length; index++) {
            const parameterName = constructorParameterNames[index];
            const resolvedType = members.get(parameterName);
            if (resolvedType && resolvedType !== Object) {
                continue;
            }

            members.set(parameterName, constructorParameterTypes[index] ?? resolvedType);
        }

        // Last, so that these never move a member found in any other way.
        for (const property of this.getTracked(POSITION_KEEPING_PROPERTIES_METADATA_KEY, target)) {
            members.set(property, members.get(property) ?? this.getDeclaredType(target, property, fieldTypes));
        }

        return members;
    }

    /**
     * Gets the members declared with decorators and their runtime types, without constructing the class.
     * @param target - The class constructor to inspect.
     * @returns A map of member name to runtime type.
     */
    static getDeclaredMembers(target: Function): Map<string, Function | undefined> {
        const fieldTypes = this.getFieldTypes(target);
        const names = new Set([...this.getTrackedProperties(target), ...fieldTypes.keys()]);
        return new Map([...names].map(name => [name, this.getDeclaredType(target, name, fieldTypes)]));
    }

    private static getDeclaredType(target: Function, property: string, fieldTypes: ReadonlyMap<string, Function | undefined>): Function | undefined {
        const fieldType = fieldTypes.get(property);
        if (fieldType && fieldType !== Object) {
            return fieldType;
        }

        const reflected = Reflect.getMetadata('design:type', target.prototype, property) as Function | undefined;
        return reflected && reflected !== Object ? reflected : fieldType;
    }

    private static track(metadataKey: string, target: Function, propertyName: string): void {
        const tracked = this.getTracked(metadataKey, target);
        if (tracked.includes(propertyName)) {
            return;
        }

        Reflect.defineMetadata(metadataKey, [...tracked, propertyName], target);
    }

    private static getTracked(metadataKey: string, target: Function): string[] {
        const legacy = Reflect.getMetadata(metadataKey, target) as string[] | undefined ?? [];
        const metadata = getStandardMetadata(target);
        const standard = metadata ? Reflect.getMetadata(metadataKey, metadata) as string[] | undefined ?? [] : [];
        return [...new Set([...legacy, ...standard])];
    }

    private static getFieldTypes(target: Function): Map<string, Function | undefined> {
        const fieldTypes = new Map<string, Function | undefined>();
        for (const field of Fields.getFieldsForType(target as Constructor)) {
            fieldTypes.set(field.name, field.type);
        }

        return fieldTypes;
    }

    private static tryGetDefaultPropertyValues(target: Function): Record<string, unknown> {
        try {
            const parameters = Array.from({ length: target.length }, () => undefined);
            const instance = Reflect.construct(target as new (...args: unknown[]) => unknown, parameters);
            if (!instance || typeof instance !== 'object') {
                return {};
            }

            return instance as Record<string, unknown>;
        } catch {
            return {};
        }
    }

    private static getRuntimeTypeFromValue(value: unknown): Function | undefined {
        if (typeof value === 'string') {
            return String;
        }

        if (typeof value === 'number') {
            return Number;
        }

        if (typeof value === 'boolean') {
            return Boolean;
        }

        if (Array.isArray(value)) {
            return Array;
        }

        if (value && typeof value === 'object') {
            const constructor = (value as { constructor?: Function }).constructor;
            if (constructor && constructor !== Object) {
                return constructor;
            }
        }

        return undefined;
    }

    private static getConstructorParameterNames(target: Function): string[] {
        const source = target.toString();
        const constructorKeyword = 'constructor(';
        const constructorStart = source.indexOf(constructorKeyword);
        if (constructorStart < 0) {
            return [];
        }

        let index = constructorStart + constructorKeyword.length;
        let depth = 1;
        let parameterSegment = '';
        while (index < source.length && depth > 0) {
            const character = source[index];
            if (character === '(') {
                depth++;
                parameterSegment += character;
            } else if (character === ')') {
                depth--;
                if (depth > 0) {
                    parameterSegment += character;
                }
            } else {
                parameterSegment += character;
            }
            index++;
        }

        const names: string[] = [];
        let current = '';
        for (const character of parameterSegment) {
            if (character === ',') {
                const candidate = current.trim();
                if (candidate.length > 0) {
                    names.push(candidate);
                }
                current = '';
            } else {
                current += character;
            }
        }

        const lastCandidate = current.trim();
        if (lastCandidate.length > 0) {
            names.push(lastCandidate);
        }

        return names
            .map(name => this.extractParameterName(name))
            .filter(name => name.length > 0);
    }

    private static extractParameterName(rawParameter: string): string {
        if (/[{}\[\]]/.test(rawParameter)) {
            return '';
        }

        const withoutRest = rawParameter.startsWith('...') ? rawParameter.substring(3) : rawParameter;
        const equalsIndex = withoutRest.indexOf('=');
        const withoutDefaultValue = equalsIndex >= 0 ? withoutRest.substring(0, equalsIndex) : withoutRest;
        const colonIndex = withoutDefaultValue.indexOf(':');
        const withoutTypeAnnotation = colonIndex >= 0
            ? withoutDefaultValue.substring(0, colonIndex)
            : withoutDefaultValue;
        return withoutTypeAnnotation.trim();
    }
}
