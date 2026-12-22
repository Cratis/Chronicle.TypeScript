// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AutoMap, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import { eventContractPath } from '../../projections/eventContractPath.js';
import type { ContractEventType, FromRecord } from '../../projections/declarative/ProjectionBuilderCore.js';
import type { ChildrenDefinitionLike } from '../../projections/modelBound/childrenAndNestedBuilder.js';
import type { JsonSchema } from '../../schemas/JsonSchema.js';
import type { ChildrenValidationContext } from './ProjectionChildrenCapabilities.js';
import type { ProjectionJoinRecord } from './ProjectionJoinRecord.js';
import { ProjectionSchemaCapabilities } from './ProjectionSchemaCapabilities.js';

type Operations = Pick<ProjectionDefinition, 'AutoMap' | 'NoAutoMapProperties'> & {
    All?: ChildrenDefinitionLike['All'];
    Nested?: object;
    RemovedWith?: unknown[];
    RemovedWithJoin?: unknown[];
    FromEventProperty?: unknown;
    Ordering?: unknown;
    Tags?: unknown[];
};

/** The parent-first string child identity join measured by join-inside-children-fluent. */
export class ProjectionChildJoinCapabilities {
    static supports(definition: ProjectionDefinition, children: Record<string, ChildrenDefinitionLike>, context: ChildrenValidationContext): boolean {
        const collections = Object.entries(children);
        if (collections.length !== 1 || !this.rootOperations(definition, context)) return false;
        const [property, child] = collections[0];
        if (!this.childOperations(child)) return false;
        const join = child.Join[0] as ProjectionJoinRecord;
        const rootFrom = context.from[0];
        const childFrom = child.From[0];
        return this.distinctEventTypes([rootFrom.Key, childFrom.Key, join?.Key])
            && this.sourceIdFrom(rootFrom) && this.childKey(childFrom, join, child.IdentifiedBy)
            && this.rootSchema(property, rootFrom, context) && this.childSchemas(property, child, join, context);
    }

    private static rootOperations(definition: ProjectionDefinition, context: ChildrenValidationContext): boolean {
        return context.from.length === 1 && !context.hasInitialModelState && !definition.SubscribesToAllEvents
            && !definition.Join?.length && this.simpleOperations(definition, AutoMap.Enabled);
    }

    private static childOperations(child: ChildrenDefinitionLike): boolean {
        return child.From?.length === 1 && child.Join?.length === 1 && !Object.keys(child.Children ?? {}).length
            && this.simpleOperations(child, AutoMap.Inherit);
    }

    private static simpleOperations(operations: Operations, autoMap: AutoMap): boolean {
        const { All, Nested, RemovedWith, RemovedWithJoin, NoAutoMapProperties, Ordering, FromEventProperty, Tags } = operations;
        return operations.AutoMap === autoMap && [RemovedWith, RemovedWithJoin, NoAutoMapProperties, Tags].every(list => !list?.length)
            && Ordering == null && FromEventProperty == null && !Object.keys(Nested ?? {}).length && this.emptyAll(All);
    }

    private static emptyAll(all: Operations['All']): boolean {
        return !Object.keys(all?.Properties ?? {}).length && !all?.IncludeChildren && (all?.AutoMap ?? AutoMap.Inherit) === AutoMap.Inherit;
    }

    private static distinctEventTypes(eventTypes: ContractEventType[]): boolean {
        return eventTypes.every(type => type?.Id && type.Generation > 0 && !type.Tombstone)
            && new Set(eventTypes.map(type => type.Id)).size === eventTypes.length;
    }

    private static sourceIdFrom({ Value }: FromRecord): boolean {
        return Value.Key === '$eventSourceId' && !Value.ParentKey;
    }

    private static childKey({ Value: from }: FromRecord, { Value: join }: ProjectionJoinRecord, identity: string): boolean {
        return from.Key === identity && !from.ParentKey && !Object.keys(from.Properties ?? {}).length
            && join?.On === identity && join.Key === '$eventSourceId' && (join.AutoMap ?? AutoMap.Inherit) === AutoMap.Inherit;
    }

    private static rootSchema(property: string, from: FromRecord, context: ChildrenValidationContext): boolean {
        const mappings = Object.entries(from.Value.Properties ?? {});
        if (mappings.length !== 1) return false;
        const [target, expression] = mappings[0];
        return target === expression && this.fields(context.schema, ['id', target, property], property)
            && this.eventFields(from.Key, eventContractPath('From', from.Key), [expression], context);
    }

    private static childSchemas(property: string, child: ChildrenDefinitionLike, join: ProjectionJoinRecord, context: ChildrenValidationContext): boolean {
        const mappings = Object.entries(join.Value.Properties ?? {});
        if (mappings.length !== 1) return false;
        const [target, source] = mappings[0];
        const identity = child.IdentifiedBy;
        const items = context.schema.properties?.[property]?.items;
        const autoMapped = this.otherField(items, [identity, target]);
        if (target !== source || !autoMapped || !this.fields(items, [identity, autoMapped, target])) return false;
        const from = child.From[0].Key;
        return this.eventFields(from, `Children.${property}.${eventContractPath('From', from)}`, [identity, autoMapped], context)
            && this.eventFields(join.Key, `Children.${property}.${eventContractPath('Join', join.Key)}`, [source], context);
    }

    private static otherField(schema: JsonSchema | undefined, mapped: string[]): string | undefined {
        return Object.keys(schema?.properties ?? {}).find(name => !mapped.includes(name));
    }

    private static eventFields(event: ContractEventType, path: string, fields: string[], context: ChildrenValidationContext): boolean {
        const schema = context.requireEventSchema(event, path);
        ProjectionSchemaCapabilities.checkProtection(schema, `${path}.EventSchema`, context.reject);
        return this.fields(schema, fields);
    }

    private static fields(schema: JsonSchema | undefined, names: string[], collection?: string): boolean {
        const fields = schema?.properties;
        return schema?.type === 'object' && !!fields && Object.keys(fields).length === names.length
            && new Set(names.map(name => name.toLowerCase())).size === names.length
            && names.every(name => this.directProperty(name) && Object.hasOwn(fields, name)
                && (name === collection ? fields[name].type === 'array' : this.plainString(fields[name])));
    }

    private static directProperty(name: string): boolean {
        return /^[A-Za-z]\w*$/.test(name) && !['true', 'True', 'false', 'False', 'Week'].includes(name);
    }

    private static plainString(schema: JsonSchema): boolean {
        return schema.type === 'string' && schema.format === undefined && schema.enum === undefined;
    }
}
