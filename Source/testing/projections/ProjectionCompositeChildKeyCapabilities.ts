// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FromRecord, RemovedWithRecord } from '../../projections/declarative/ProjectionBuilderCore.js';
import type { ChildrenDefinitionLike } from '../../projections/modelBound/childrenAndNestedBuilder.js';
import type { JsonSchema } from '../../schemas/JsonSchema.js';
import type { ChildrenValidationContext } from './ProjectionChildrenCapabilities.js';
import { ProjectionExpressionEvaluator } from './ProjectionExpressionEvaluator.js';

/** A composite child identity: each key part name mapped to its string value. */
export type CompositeChildIdentity = Record<string, string>;

const kernelBacked = 'require a kernel-backed test (ChronicleKernelScenario / live kernel)';
const composite = /^\$composite\(/;
const twoParts = /^\$composite\(([A-Za-z_]\w*)=\1,([A-Za-z_]\w*)=\2\)$/;
// The kernel normalizes dashed Guid text in structured identities; that value shape is not measured here.
const guidText = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

/**
 * The composite child-key intersection measured by the three composite-child-keys fixtures:
 * one typed collection identified by an object of two plain-string parts, each read from the
 * same-named plain-string event property, for creation, update and removal (Chronicle 19.266.0).
 */
export class ProjectionCompositeChildKeyCapabilities {
    static matches(expression: string): boolean {
        return composite.test(expression);
    }

    /** The identity an event carries, or undefined when a part is missing or outside the measured string value shape. */
    static value(expression: string, content: unknown): CompositeChildIdentity | undefined {
        const names = this.parts(expression);
        if (!names) return undefined;
        const parts: [string, string][] = [];
        for (const name of names) {
            const value = ProjectionExpressionEvaluator.pathValue(content, name);
            if (typeof value !== 'string' || guidText.test(value)) return undefined;
            parts.push([name, value]);
        }
        return Object.fromEntries(parts);
    }

    /** Kernel StructuralKeyEquality: the same part names with ordinally equal values. */
    static equal(stored: unknown, identity: CompositeChildIdentity): boolean {
        if (typeof stored !== 'object' || stored === null) return false;
        const names = Object.keys(identity);
        return Object.keys(stored).length === names.length &&
            names.every(name => Object.hasOwn(stored, name) && (stored as Record<string, unknown>)[name] === identity[name]);
    }

    static validate(children: Record<string, ChildrenDefinitionLike>, context: ChildrenValidationContext): void {
        for (const [property, child] of Object.entries(children)) {
            const entries = [...(child.From ?? []), ...(child.RemovedWith ?? [])];
            const items = context.schema.properties?.[property]?.items?.properties;
            const identifier = items?.[child.IdentifiedBy];
            if (!entries.some(entry => this.matches(entry.Value.Key)) && identifier?.type !== 'object') continue;
            const path = `Children.${property}`;
            const reject = (detail: string): never => context.reject(path,
                `composite child keys ${detail}; ${kernelBacked}`, context.declarationFor(path));
            if (Object.keys(children).length !== 1) reject('with multiple collections');
            if (child.From?.length !== 1 || (child.RemovedWith?.length ?? 0) > 1) reject('outside a single child From and optional RemovedWith');
            if (Object.entries(items ?? {}).some(([name, schema]) => name !== child.IdentifiedBy && !this.plainString(schema))) {
                reject('combined with non-string child fields');
            }
            this.validateRoot(property, entries.map(entry => entry.Key.Id), context, reject);
            const names = this.identifierParts(identifier) ?? reject('without an object identifier of two plain-string properties');
            for (const entry of entries) this.validateEntry(entry, names, path, context, reject);
        }
    }

    private static validateEntry(entry: FromRecord | RemovedWithRecord, names: string[], path: string, context: ChildrenValidationContext,
        reject: (detail: string) => never): void {
        const parts = this.parts(entry.Value.Key) ?? reject('other than two distinct same-named parts');
        if (!parts.every(name => names.includes(name))) reject('that do not match the identifier properties');
        const eventSchema = context.requireEventSchema(entry.Key, path);
        if (!parts.every(name => this.plainString(eventSchema.properties?.[name]))) reject('read from anything but plain-string event properties');
    }

    private static validateRoot(property: string, childEvents: string[], context: ChildrenValidationContext, reject: (detail: string) => never): void {
        if (context.from.length !== 1 || context.removedWith.length > 1 || [...context.from, ...context.removedWith].some(entry =>
            entry.Value.Key !== '$eventSourceId' || childEvents.includes(entry.Key.Id))) {
            reject('without an independent source-ID root From and optional RemovedWith');
        }
        if (Object.entries(context.schema.properties ?? {}).some(([name, schema]) => name !== property && !this.plainString(schema))) {
            reject('combined with non-string root fields');
        }
        if (Object.values(context.from[0].Value.Properties ?? {}).some(expression => !/^(?!(?:true|True|false|False)$)[A-Za-z_]\w*$/.test(expression))) {
            reject('combined with non-content root mappings');
        }
    }

    private static parts(expression: string): string[] | undefined {
        const match = twoParts.exec(expression);
        if (!match || match[1].toLowerCase() === match[2].toLowerCase()) return undefined;
        return [match[1], match[2]];
    }

    private static identifierParts(schema: JsonSchema | undefined): string[] | undefined {
        if (schema?.type !== 'object' || !schema.properties) return undefined;
        const entries = Object.entries(schema.properties);
        if (entries.length !== 2 || !entries.every(([, property]) => this.plainString(property))) return undefined;
        return entries.map(([name]) => name);
    }

    private static plainString(schema: JsonSchema | undefined): boolean {
        return schema?.type === 'string' && !schema.format;
    }
}
