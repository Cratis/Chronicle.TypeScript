// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AutoMap, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import { eventContractPath } from '../../projections/eventContractPath.js';
import type { ChildrenDefinitionLike, FromRecord } from '../../projections/modelBound/childrenAndNestedBuilder.js';
import type { JsonSchema } from '../../schemas/JsonSchema.js';
import type { ChildrenValidationContext } from './ProjectionChildrenCapabilities.js';
import { ProjectionSchemaCapabilities } from './ProjectionSchemaCapabilities.js';

type Operations = Pick<ProjectionDefinition, 'AutoMap' | 'NoAutoMapProperties'> & {
    All?: ChildrenDefinitionLike['All'];
    Join?: unknown[];
    Nested?: object;
    RemovedWith?: unknown[];
    RemovedWithJoin?: unknown[];
    FromEventProperty?: unknown;
    Ordering?: unknown;
    Tags?: unknown[];
};

type Child = [property: string, definition: ChildrenDefinitionLike];

/** The parent-first, source-ID root and two string-keyed collections measured by nested-string-children-fluent. */
export class ProjectionNestedChildrenCapabilities {
    static supports(definition: ProjectionDefinition, children: Record<string, ChildrenDefinitionLike>, context: ChildrenValidationContext): boolean {
        const parents = Object.entries(children);
        if (parents.length !== 1) return false;
        const parent = parents[0];
        const leaves = Object.entries(parent[1].Children ?? {});
        if (leaves.length !== 1 || Object.keys(leaves[0][1].Children ?? {}).length) return false;
        const leaf = leaves[0];
        return this.root(definition, parent[0], context) && this.hierarchy(parent, leaf, context.from[0]) && this.schemas(parent, leaf, context);
    }

    private static root(definition: ProjectionDefinition, collection: string, context: ChildrenValidationContext): boolean {
        return !definition.SubscribesToAllEvents && !context.hasInitialModelState && context.from.length === 1
            && this.onlyFrom(definition, AutoMap.Enabled) && this.rootFrom(context.from[0], collection);
    }

    private static hierarchy(parent: Child, leaf: Child, root: FromRecord): boolean {
        const [parentProperty, outer] = parent;
        const [leafProperty, inner] = leaf;
        const names = [outer.IdentifiedBy, leafProperty, inner.IdentifiedBy];
        if (![parentProperty, ...names].every(this.directProperty) || !this.distinctNames(names)) return false;
        const parentFrom = this.childFrom(outer, '');
        const leafFrom = this.childFrom(inner, outer.IdentifiedBy);
        return !!parentFrom && !!leafFrom && new Set([root.Key.Id, parentFrom.Key.Id, leafFrom.Key.Id]).size === 3;
    }

    private static onlyFrom(operations: Operations, autoMap: AutoMap): boolean {
        const { All, Join, Nested, RemovedWith, RemovedWithJoin, NoAutoMapProperties, Ordering, FromEventProperty, Tags } = operations;
        const lists = [Join, RemovedWith, RemovedWithJoin, NoAutoMapProperties, Tags];
        const optional = [Ordering, FromEventProperty];
        return operations.AutoMap === autoMap && lists.every(list => !list?.length) && optional.every(entry => entry == null)
            && !Object.keys(Nested ?? {}).length && this.emptyAll(All);
    }

    private static emptyAll(all: Operations['All'] | undefined): boolean {
        return !Object.keys(all?.Properties ?? {}).length && !all?.IncludeChildren && (all?.AutoMap ?? AutoMap.Inherit) === AutoMap.Inherit;
    }

    private static rootFrom(root: FromRecord, collection: string): boolean {
        const mappings = Object.entries(root.Value.Properties ?? {});
        if (!this.directFrom(root, '$eventSourceId', '') || mappings.length !== 1) return false;
        const [target, expression] = mappings[0];
        return target === expression && this.directProperty(target) && this.distinctNames(['id', target, collection]);
    }

    private static childFrom(child: ChildrenDefinitionLike, parentKey: string): FromRecord | undefined {
        const [entry] = child.From ?? [];
        return child.From?.length === 1 && this.onlyFrom(child, AutoMap.Inherit) && this.directFrom(entry, child.IdentifiedBy, parentKey)
            && !Object.keys(entry.Value.Properties ?? {}).length ? entry : undefined;
    }

    private static directFrom(entry: FromRecord, key: string, parentKey: string): boolean {
        return !!entry.Key.Id && entry.Key.Generation > 0 && !entry.Key.Tombstone
            && entry.Value.Key === key && (entry.Value.ParentKey ?? '') === parentKey;
    }

    private static schemas(parent: Child, leaf: Child, context: ChildrenValidationContext): boolean {
        const [parentProperty, outer] = parent;
        const [leafProperty, inner] = leaf;
        const rootFrom = context.from[0];
        const rootField = Object.keys(rootFrom.Value.Properties)[0];
        if (!this.stringFields(context.schema, ['id', rootField, parentProperty], parentProperty)) return false;
        const parentItems = context.schema.properties![parentProperty].items;
        const leafItems = parentItems?.properties?.[leafProperty]?.items;
        const parentField = this.mappedField(parentItems, outer.IdentifiedBy, leafProperty);
        const leafField = this.mappedField(leafItems, inner.IdentifiedBy);
        if (!parentField || !leafField) return false;
        const parentPath = `Children.${parentProperty}`;
        return this.eventFields(rootFrom, '', [rootField], context)
            && this.eventFields(outer.From[0], `${parentPath}.`, [outer.IdentifiedBy, parentField], context)
            && this.eventFields(inner.From[0], `${parentPath}.Children.${leafProperty}.`, [inner.IdentifiedBy, outer.IdentifiedBy, leafField], context);
    }

    private static mappedField(schema: JsonSchema | undefined, identifier: string, collection?: string): string | undefined {
        const structural = collection ? [identifier, collection] : [identifier];
        const field = Object.keys(schema?.properties ?? {}).find(name => !structural.includes(name));
        return field && this.stringFields(schema, [...structural, field], collection) ? field : undefined;
    }

    private static eventFields(from: FromRecord, prefix: string, fields: string[], context: ChildrenValidationContext): boolean {
        const path = `${prefix}${eventContractPath('From', from.Key)}`;
        const schema = context.requireEventSchema(from.Key, path);
        ProjectionSchemaCapabilities.checkProtection(schema, `${path}.EventSchema`, context.reject);
        return this.stringFields(schema, fields);
    }

    private static stringFields(schema: JsonSchema | undefined, fields: string[], collection?: string): boolean {
        const properties = schema?.properties;
        if (schema?.type !== 'object' || !properties || Object.keys(properties).length !== fields.length) return false;
        return this.distinctNames(fields) && fields.every(name => this.directProperty(name) && Object.hasOwn(properties, name)
            && (name === collection ? properties[name].type === 'array' : this.plainString(properties[name])));
    }

    private static plainString(schema: JsonSchema): boolean {
        return schema.type === 'string' && schema.format === undefined && schema.enum === undefined;
    }

    private static distinctNames(names: string[]): boolean {
        return new Set(names.map(name => name.toLowerCase())).size === names.length;
    }

    private static directProperty(name: string): boolean {
        return /^[A-Za-z]\w*$/.test(name) && !['true', 'True', 'false', 'False', 'Week'].includes(name);
    }
}
