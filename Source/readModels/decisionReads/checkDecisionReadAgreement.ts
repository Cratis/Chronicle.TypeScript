// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ReadModelObserverType, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import type { ChronicleConnection } from '../../connection/ChronicleConnection.js';
import { decisionEventTypes, isEventSourceKey, type DecisionReadAssessment } from './assessDecisionRead.js';
import { DecisionReadRefusalReason } from './DecisionReadRefusalReason.js';
import { DecisionReadRefused } from './DecisionReadRefused.js';

/** Checks that the kernel folds the admitted projection shape, not a different registration. */
export async function checkDecisionReadAgreement(connection: ChronicleConnection, eventStore: string, type: Constructor,
    assessment: Extract<DecisionReadAssessment, { isAdmitted: true }>): Promise<void> {
    const { definition: client, eventTypes } = assessment;
    const request = { EventStore: eventStore };
    const { ReadModels } = await connection.readModels.getDefinitions(request);
    const models = ReadModels.filter(model => model.Type?.Identifier === client.ReadModel);
    const { items } = await connection.projections.getAllDefinitions(request);
    const projections = items.filter(definition => definition.Identifier === client.Identifier);
    const [model] = models;
    const observerMatches = models.length === 1 && model.ObserverIdentifier === client.Identifier &&
        model.ObserverType === ReadModelObserverType.Projection;
    if (!observerMatches || projections.length !== 1 || !matchesShape(client, projections[0])) {
        throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type);
    }
    const kernel = projections[0];
    const ids = new Set(eventTypes.map(type => type.id.value));
    const kernelTypes = decisionEventTypes(kernel);
    const typesMatch = kernelTypes.length === ids.size && kernelTypes.every(type => ids.has(type.id.value));
    if (!typesMatch || ![...kernel.From, ...kernel.RemovedWith].every(({ Value }) => isEventSourceKey(Value?.Key))) {
        throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type);
    }
}

function matchesShape(client: ProjectionDefinition, kernel: ProjectionDefinition): boolean {
    const routesMatch = kernel.ReadModel === client.ReadModel && kernel.EventSequenceId === client.EventSequenceId &&
        kernel.SubscribesToAllEvents === client.SubscribesToAllEvents && !kernel.FromEventProperty;
    const clientCounts = shapeCounts(client);
    return routesMatch && shapeCounts(kernel).every((count, index) => count === clientCounts[index]);
}

function shapeCounts(definition: ProjectionDefinition): number[] {
    return [definition.Join.length, definition.RemovedWithJoin.length, Object.keys(definition.Children).length,
        Object.keys(definition.Nested).length, definition.FromEvery.length];
}
