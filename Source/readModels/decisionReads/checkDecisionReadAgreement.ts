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

/** How long a decision read waits for the kernel to apply a registration that has not appeared yet, in milliseconds. */
export const maxWaitForMissingDefinitions = 10_000;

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
    const { models, projections } = await listDefinitions(connection, eventStore, client);
    const detail = definitionCountDifference(models.length, projections.length, client);
    if (detail) throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type, detail);

    const differences = getAgreementDifferences(models[0], projections[0], client, new Set(eventTypes.map(eventType => eventType.id.value)));
    if (differences.length > 0) {
        throw new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type, `The kernel definition differs in: ${differences.join(', ')}.`);
    }
}

/**
 * Lists the kernel's definitions for the read model. The kernel accepts a projection registration and applies it in the
 * background, so a definition that is not listed yet is waited for, with short calls and a bounded total wait.
 */
async function listDefinitions(connection: ChronicleConnection, eventStore: string, client: ProjectionDefinition):
    Promise<{ models: ReadModelDefinition[]; projections: ProjectionDefinition[] }> {
    const request = { EventStore: eventStore };
    let delay = 50;
    let waited = 0;
    for (;;) {
        const { ReadModels } = await connection.readModels.getDefinitions(request);
        const models = ReadModels.filter(model => model.Type?.Identifier === client.ReadModel);
        const { items } = await connection.projections.getAllDefinitions(request);
        const projections = items.filter(definition => definition.Identifier === client.Identifier);
        if ((models.length > 0 && projections.length > 0) || waited >= maxWaitForMissingDefinitions) return { models, projections };
        await new Promise(resolve => setTimeout(resolve, delay));
        waited += delay;
        delay = Math.min(delay * 2, 1000);
    }
}

function definitionCountDifference(models: number, projections: number, client: ProjectionDefinition): string | undefined {
    if (models === 0) return `The read-model definition '${client.ReadModel}' is missing on the kernel.`;
    if (projections === 0) return `The projection definition '${client.Identifier}' is missing on the kernel.`;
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
