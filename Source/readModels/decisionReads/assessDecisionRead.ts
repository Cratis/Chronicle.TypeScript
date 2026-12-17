// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventType } from '../../events/EventType.js';
import { EventTypeGeneration } from '../../events/EventTypeGeneration.js';
import { EventTypeId } from '../../events/EventTypeId.js';
import { getReducerMetadata } from '../../reducers/reducer.js';
import { JsonSchemaGenerator } from '../../schemas/JsonSchemaGenerator.js';
import { getReadModelId, getReadModelMetadata } from '../readModel.js';
import { DecisionReadRefusalReason as Reason } from './DecisionReadRefusalReason.js';

export type DecisionReadAssessment =
    | { readonly isAdmitted: false; readonly reason: Reason }
    | { readonly isAdmitted: true; readonly definition: ProjectionDefinition; readonly eventTypes: EventType[]; readonly guidKey: boolean };

/** The event types that can change a model, taking the first generation for each distinct id. */
export function decisionEventTypes(definition: ProjectionDefinition): EventType[] {
    const types = new Map<string, EventType>();
    for (const { Key } of [...definition.From, ...definition.RemovedWith]) {
        if (Key && !types.has(Key.Id)) types.set(Key.Id, new EventType(new EventTypeId(Key.Id), new EventTypeGeneration(Key.Generation), Key.Tombstone));
    }
    return [...types.values()];
}

/** Whether the projection uses the source id implicitly or explicitly. */
export function isEventSourceKey(expression?: string): boolean {
    return !expression || expression === '$eventSourceId';
}

/** Assesses the local projection shape in refusal precedence order. */
export function assessDecisionRead(type: Constructor, reducers: readonly Constructor[], definitions: readonly ProjectionDefinition[]): DecisionReadAssessment {
    const refuse = (reason: Reason): DecisionReadAssessment => ({ isAdmitted: false, reason });
    if (reducers.some(reducer => getReducerMetadata(reducer)?.readModel === type)) return refuse(Reason.Reducer);
    const readModelId = getReadModelId(type);
    const matches = definitions.filter(definition => definition.ReadModel === readModelId);
    if (matches.length !== 1) return refuse(Reason.AmbiguousProjection);
    const [definition] = matches;
    const shapeRefusal = routingRefusal(definition) ?? topologyRefusal(definition);
    if (shapeRefusal !== undefined) return refuse(shapeRefusal);

    const eventTypes = decisionEventTypes(definition);
    if (!eventTypes.length) return refuse(Reason.NoEventTypes);
    if (eventTypes.some(eventType => eventType.id.value.includes(','))) return refuse(Reason.UnsupportedEventTypeId);

    const keyKind = schemaKeyKind(type);
    if (!keyKind) return refuse(Reason.KeyConversion);
    return { isAdmitted: true, definition, eventTypes, guidKey: keyKind === 'guid' };
}

function routingRefusal(definition: ProjectionDefinition): Reason | undefined {
    if (definition.EventSequenceId !== EventSequenceId.eventLog.value) return Reason.NotEventLog;
    if (definition.Join.length || definition.RemovedWithJoin.length) return Reason.Join;
    if (Object.keys(definition.Children).length || Object.keys(definition.Nested).length) return Reason.Hierarchy;
    return undefined;
}

function topologyRefusal(definition: ProjectionDefinition): Reason | undefined {
    if (definition.SubscribesToAllEvents) return Reason.OpenEndedEventTypes;
    if (definition.FromEvery.length) return Reason.Derivatives;
    if (definition.FromEventProperty) return Reason.FromEventProperty;
    const sourceKeyed = [...definition.From, ...definition.RemovedWith].every(({ Value }) =>
        isEventSourceKey(Value?.Key) && isEventSourceKey(Value?.ParentKey));
    if (!sourceKeyed || !isEventSourceKey(definition.All?.Key)) return Reason.NotEventSourceKeyed;
    return undefined;
}

function schemaKeyKind(type: Constructor): 'guid' | 'string' | undefined {
    const schema = getReadModelMetadata(type)?.schema ?? JsonSchemaGenerator.generate(type);
    const key = schema.properties?.id ?? schema.properties?.Id;
    if (key?.type !== 'string') return undefined;
    if (!key.format) return 'string';
    if (key.format === 'guid' || key.format === 'uuid') return 'guid';
    return undefined;
}
