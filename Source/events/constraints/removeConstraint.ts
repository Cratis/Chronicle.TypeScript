// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { ChronicleClassDecorator } from '../../types/standardDecoratorMetadata.js';

const KEY = 'chronicle:constraint:remove';

/** A constraint released by an event class, with the properties carrying the value it releases. */
export interface RemovedConstraint {
    /** Exact name of the constraint to release. */
    name: string;
    /** Properties carrying the value to release in per-value mode, in constrained-property order. */
    properties: string[];
}

/**
 * Marks an event class as releasing a named constraint when appended. May be applied repeatedly.
 * In per-value mode the properties name the value to release, listed in the same order as the constrained
 * properties; without properties the event releases every value its event source holds in the constraint's scope.
 * Per-event-source mode always releases the one value the event source holds.
 * @param name - Exact name of the constraint to release.
 * @param properties - Optional properties carrying the value to release in per-value mode.
 * @returns A class decorator.
 */
export function removeConstraint(name: string, ...properties: string[]): ChronicleClassDecorator {
    return (target: object) => {
        const existing = Reflect.getOwnMetadata(KEY, target) as RemovedConstraint[] | undefined ?? [];
        Reflect.defineMetadata(KEY, [...existing, { name, properties }], target);
    };
}

/** Gets the constraints released by this event class, nearest declaration first, one entry per name. */
export function getRemovedConstraints(type: Function): RemovedConstraint[] {
    const removed = new Map<string, RemovedConstraint>();
    for (let current: object | null = type; current && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
        for (const entry of Reflect.getOwnMetadata(KEY, current) as RemovedConstraint[] | undefined ?? []) {
            if (!removed.has(entry.name)) removed.set(entry.name, entry);
        }
    }
    return [...removed.values()];
}

/** Gets the constraint names released by this event class. */
export function getRemovedConstraintNames(type: Function): string[] {
    return getRemovedConstraints(type).map(entry => entry.name);
}
