// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer } from '@cratis/fundamentals';
import { getEventTypeMetadata } from '../events/eventTypeDecorator.js';
import { createLogger } from '../logging/createLogger.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { JsonSchema } from '../schemas/JsonSchema.js';
import { schemaDeclaredTypes } from '../schemas/schemaDeclaredTypes.js';

export type CheckSubclassMembers = (event: object, eventConstructor: Function | undefined) => void;
export const skipSubclassMemberCheck: CheckSubclassMembers = () => {};

type Member = { readonly name: string; readonly check: Check };
type ClassCheck = {
    readonly kind: 'class';
    readonly path: string;
    readonly prototype: object;
    readonly declared: ReadonlySet<string>;
    readonly members: readonly Member[];
};
type Check = { readonly kind: 'array'; readonly item: Check } | ClassCheck;
type Plan = { readonly eventTypeId: string; readonly members: readonly Member[]; readonly warned: Set<string> };
type Seen = { readonly checks: Set<Check>; names?: string[]; prototype?: object | null };

const maxDepth = 32;
const plans = new WeakMap<Function, Plan | null>();
const warnedByTypeId = new Map<string, Set<string>>();

export function createSubclassMemberWarning(logger?: IChronicleLogger): CheckSubclassMembers {
    const { warn } = createLogger('Chronicle.EventSequence', logger);
    return (event, eventConstructor) => {
        if (!eventConstructor) return;
        try {
            const cached = plans.get(eventConstructor);
            const plan = cached === undefined ? compile(eventConstructor) : cached;
            if (!plan) return;
            const { eventTypeId, members, warned } = plan;
            new Inspection(warned, (path, subclass, memberCount) => {
                warned.add(path);
                warn('Subclass members are not stored. Declare the member with the subclass type to store them.', { eventTypeId, path, subclass, memberCount });
            }).visitMembers(event, members);
        } catch {
            // Reflection, schema resolution and logging are best effort, never part of the append outcome.
        }
    };
}

function compile(eventConstructor: Function): Plan | null {
    plans.set(eventConstructor, null);
    const metadata = getEventTypeMetadata(eventConstructor);
    if (!metadata) return null;
    const members = compileMembers(metadata.schema, '', 0);
    if (members.length === 0) return null;
    const eventTypeId = metadata.eventType.id.value;
    const warned = warnedByTypeId.get(eventTypeId) ?? new Set<string>();
    warnedByTypeId.set(eventTypeId, warned);
    const plan = { eventTypeId, members, warned };
    plans.set(eventConstructor, plan);
    return plan;
}

function compileMembers(schema: JsonSchema, path: string, depth: number): Member[] {
    const members: Member[] = [];
    for (const [name, property] of Object.entries(schema.properties ?? {})) {
        const check = compileCheck(property, path ? `${path}.${name}` : name, depth + 1);
        if (check) members.push({ name, check });
    }
    return members;
}

function compileCheck(schema: JsonSchema, path: string, depth: number): Check | undefined {
    if (depth > maxDepth) return undefined;
    if (schema.type === 'array' && schema.items) {
        const item = compileCheck(schema.items, `${path}[]`, depth + 1);
        return item && { kind: 'array', item };
    }
    if (schema.additionalProperties !== false) return undefined;
    const prototype = schemaDeclaredTypes.get(schema)?.prototype as object | undefined;
    if (!prototype) return undefined;
    return { kind: 'class', path, prototype, declared: new Set(Object.keys(schema.properties ?? {})), members: compileMembers(schema, path, depth) };
}

// Member names can be runtime keys that hold personal data, so only their number is reported.
type Report = (path: string, subclass: string, memberCount: number) => void;

class Inspection {
    private readonly _seen = new WeakMap<object, Seen>();

    constructor(private readonly _warned: ReadonlySet<string>, private readonly _report: Report) {}

    visitMembers(value: object, members: readonly Member[]): void {
        for (const { name, check } of members) this.visit(dataValue(value, name), check);
    }

    private visit(value: unknown, check: Check): void {
        if (!value || typeof value !== 'object') return;
        const observation = this.observationFor(value);
        if (observation.checks.has(check)) return;
        observation.checks.add(check);

        if (check.kind === 'array') {
            this.visitItems(value, check.item, observation);
        } else {
            this.reportExtraMembers(value, check, observation);
            this.visitMembers(value, check.members);
        }
    }

    private observationFor(value: object): Seen {
        const existing = this._seen.get(value);
        if (existing) return existing;
        const observation = { checks: new Set<Check>() };
        this._seen.set(value, observation);
        return observation;
    }

    private visitItems(value: object, item: Check, observation: Seen): void {
        if (!Array.isArray(value)) return;
        for (const name of observation.names ??= Object.getOwnPropertyNames(value)) {
            const index = Number(name);
            if (String(index >>> 0) === name && index < 0xffffffff) this.visit(dataValue(value, name), item);
        }
    }

    private reportExtraMembers(value: object, check: ClassCheck, observation: Seen): void {
        if (this._warned.has(check.path)) return;
        if (observation.prototype === undefined) observation.prototype = Object.getPrototypeOf(value) as object | null;
        if (!isStrictSubclass(observation.prototype, check.prototype)) return;

        const extra = (observation.names ??= Object.getOwnPropertyNames(value)).filter(name =>
            !check.declared.has(name) && name !== JsonSerializer.DerivedTypeIdProperty && dataValue(value, name) !== undefined);
        if (extra.length > 0) this._report(check.path, className(observation.prototype), extra.length);
    }
}

function className(prototype: object | null | undefined): string {
    const constructor = prototype ? dataValue(prototype, 'constructor') : undefined;
    const name = typeof constructor === 'function' ? dataValue(constructor, 'name') : undefined;
    return typeof name === 'string' ? name : '';
}

function dataValue(value: object, name: string): unknown {
    return dataDescriptor(value, name)?.value;
}

function dataDescriptor(value: object, name: string): PropertyDescriptor | undefined {
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor : undefined;
}

function isStrictSubclass(prototype: object | null, declared: object): boolean {
    if (!prototype || prototype === declared) return false;
    for (let depth = 0; depth < maxDepth && prototype; depth++) {
        prototype = Object.getPrototypeOf(prototype) as object | null;
        if (prototype === declared) return true;
    }
    return false;
}
