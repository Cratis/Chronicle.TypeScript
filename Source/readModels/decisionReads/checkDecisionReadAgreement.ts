// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionCallObserver } from '../../EventStoreStartupTracker.js';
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

/**
 * Checks that the kernel folds the admitted projection shape, not a different registration.
 *
 * The kernel accepts a projection registration and applies it in the background, so a definition that is not listed yet
 * is waited for, with short calls, until one deadline for the whole check. A duplicated or differing definition is
 * rechecked once, without waiting, in case the first listing caught a registration in flight.
 */
export async function checkDecisionReadAgreement(connection: ChronicleConnection, eventStore: string, type: Constructor,
    assessment: Admitted, observe: ProjectionCallObserver = call => call()): Promise<void> {
    const { definition: client, eventTypes } = assessment;
    const eventTypeIds = new Set(eventTypes.map(eventType => eventType.id.value));
    const deadline = performance.now() + maxWaitForMissingDefinitions;
    let rechecked = false;
    let delay = 50;
    let stillMissing: string | undefined;
    for (;;) {
        const remaining = deadline - performance.now();
        const listed = remaining > 0 ? await listDefinitions(connection, eventStore, client, remaining, observe) : undefined;
        if (!listed) throw refused(type, stillMissing ?? `The kernel did not list the definitions within ${maxWaitForMissingDefinitions} ms.`);
        const { models, projections } = listed;
        const missing = definitionMissing(models.length, projections.length, client);
        const detail = definitionDuplicated(models.length, projections.length) ?? missing ?? differences(models[0], projections[0], client, eventTypeIds);
        if (!detail) return;
        if (missing === detail) {
            stillMissing = `${detail} The kernel did not list it within ${maxWaitForMissingDefinitions} ms.`;
            const wait = Math.min(delay, deadline - performance.now());
            if (wait <= 0) throw refused(type, detail);
            await new Promise(resolve => setTimeout(resolve, wait));
            delay = Math.min(delay * 2, 1000);
            continue;
        }
        if (rechecked) throw refused(type, detail);
        rechecked = true;
    }
}

function refused(type: Constructor, detail: string): DecisionReadRefused {
    return new DecisionReadRefused(DecisionReadRefusalReason.DefinitionMismatch, type, detail);
}

/** Lists the kernel's definitions for the read model; undefined when the listing outlasts the remaining time. */
async function listDefinitions(connection: ChronicleConnection, eventStore: string, client: ProjectionDefinition, remaining: number, observe: ProjectionCallObserver):
    Promise<{ models: ReadModelDefinition[]; projections: ProjectionDefinition[] } | undefined> {
    const request = { EventStore: eventStore };
    const signal = AbortSignal.timeout(Math.ceil(remaining));
    try {
        const { ReadModels } = await connection.readModels.getDefinitions(request, { signal });
        const { items } = await observe(() => connection.projections.getAllDefinitions(request, { signal }), reply => reply != null);
        return {
            models: ReadModels.filter(model => model.Type?.Identifier === client.ReadModel),
            projections: items.filter(definition => definition.Identifier === client.Identifier)
        };
    } catch (error) {
        if (signal.aborted) return undefined;
        throw error;
    }
}

function definitionDuplicated(models: number, projections: number): string | undefined {
    if (models > 1 || projections > 1) return `The kernel lists multiple ${models > 1 ? 'read-model' : 'projection'} definitions.`;
    return undefined;
}

function definitionMissing(models: number, projections: number, client: ProjectionDefinition): string | undefined {
    if (models === 0) return `The read-model definition '${client.ReadModel}' is missing on the kernel.`;
    if (projections === 0) return `The projection definition '${client.Identifier}' is missing on the kernel.`;
    return undefined;
}

function differences(model: ReadModelDefinition, kernel: ProjectionDefinition, client: ProjectionDefinition, eventTypeIds: Set<string>): string | undefined {
    const fields = getAgreementDifferences(model, kernel, client, eventTypeIds);
    return fields.length > 0 ? `The kernel definition differs in: ${fields.join(', ')}.` : undefined;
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
