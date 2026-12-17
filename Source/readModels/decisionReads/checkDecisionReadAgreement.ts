// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventGenerationDelivery, ReadModelObserverType, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import type { ChronicleConnection } from '../../connection/ChronicleConnection.js';
import { decisionEventTypes, type DecisionReadAssessment } from './assessDecisionRead.js';
import { DecisionReadRefusalReason } from './DecisionReadRefusalReason.js';
import { DecisionReadRefused } from './DecisionReadRefused.js';

type Admitted = Extract<DecisionReadAssessment, { isAdmitted: true }>;
type ReadModelDefinition = Awaited<ReturnType<ChronicleConnection['readModels']['getDefinitions']>>['ReadModels'][number];

/** Checks that the kernel folds the admitted projection shape, not a different registration. */
export async function checkDecisionReadAgreement(connection: ChronicleConnection, eventStore: string, type: Constructor,
    assessment: Admitted): Promise<void> {
    try {
        await checkAgreement(connection, eventStore, type, assessment);
    } catch (error) {
        if (!(error instanceof DecisionReadRefused)) throw error;
        // Definitions may have arrived after the first listing. Recheck without re-registering.
        await checkAgreement(connection, eventStore, type, assessment);
    }
}

async function checkAgreement(connection: ChronicleConnection, eventStore: string, type: Constructor, assessment: Admitted): Promise<void> {
    const { definition: client, eventTypes } = assessment;
    const request = { EventStore: eventStore };
    const { ReadModels } = await connection.readModels.getDefinitions(request);
    const models = ReadModels.filter(model => model.Type?.Identifier === client.ReadModel);
    const { items } = await connection.projections.getAllDefinitions(request);
    const projections = items.filter(definition => definition.Identifier === client.Identifier);
    const detail = definitionCountDifference(models.length, projections.length);
    if (detail) throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type, detail);

    const differences = getAgreementDifferences(models[0], projections[0], client, new Set(eventTypes.map(eventType => eventType.id.value)));
    if (differences.length > 0) {
        throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type, `The kernel definition differs in: ${differences.join(', ')}.`);
    }
}

function definitionCountDifference(models: number, projections: number): string | undefined {
    if (models === 0 || projections === 0) {
        return `The ${models === 0 ? 'read-model' : 'projection'} definition is missing on the kernel.`;
    }
    if (models !== 1 || projections !== 1) {
        return `The kernel lists multiple ${models !== 1 ? 'read-model' : 'projection'} definitions.`;
    }
    return undefined;
}

function getAgreementDifferences(model: ReadModelDefinition, kernel: ProjectionDefinition, client: ProjectionDefinition, eventTypeIds: Set<string>): string[] {
    return Object.entries({
        ObserverIdentifier: model.ObserverIdentifier === client.Identifier,
        ObserverType: model.ObserverType === ReadModelObserverType.Projection,
        ReadModel: kernel.ReadModel === client.ReadModel,
        EventSequenceId: kernel.EventSequenceId === client.EventSequenceId,
        GenerationDelivery: (kernel.GenerationDelivery ?? EventGenerationDelivery.Compatibility) ===
            (client.GenerationDelivery ?? EventGenerationDelivery.Compatibility),
        SubscribesToAllEvents: (kernel.SubscribesToAllEvents ?? false) === (client.SubscribesToAllEvents ?? false),
        Join: kernel.Join.length === client.Join.length,
        RemovedWithJoin: kernel.RemovedWithJoin.length === client.RemovedWithJoin.length,
        Children: Object.keys(kernel.Children).length === Object.keys(client.Children).length,
        Nested: Object.keys(kernel.Nested).length === Object.keys(client.Nested).length,
        FromEvery: kernel.FromEvery.length === client.FromEvery.length,
        // Absent messages decode as undefined; a present, empty message still changes routing.
        FromEventProperty: kernel.FromEventProperty == null,
        EventTypes: eventTypesAgree(kernel, eventTypeIds),
        'All.Key': normalizeKey(kernel.All?.Key) === normalizeKey(client.All?.Key),
        'From event types or key routing': keyRoutesAgree(kernel.From, client.From),
        'RemovedWith event types or key routing': keyRoutesAgree(kernel.RemovedWith, client.RemovedWith)
    }).filter(([, agrees]) => !agrees).map(([field]) => field);
}

function eventTypesAgree(kernel: ProjectionDefinition, eventTypeIds: Set<string>): boolean {
    const kernelTypes = decisionEventTypes(kernel);
    return kernelTypes.length === eventTypeIds.size && kernelTypes.every(type => eventTypeIds.has(type.id.value));
}

type KeyRoute = ProjectionDefinition['From'][number] | ProjectionDefinition['RemovedWith'][number];

function keyRoutesAgree(kernel: KeyRoute[], client: KeyRoute[]): boolean {
    return kernel.length === client.length && kernel.every(({ Key, Value }) => {
        const expected = client.find(route => route.Key?.Id === Key?.Id)?.Value;
        return expected !== undefined && Value !== undefined && normalizeKey(Value.Key) === normalizeKey(expected.Key) &&
            normalizeKey(Value.ParentKey) === normalizeKey(expected.ParentKey);
    });
}

function normalizeKey(key?: string): string {
    return key || '$eventSourceId';
}
