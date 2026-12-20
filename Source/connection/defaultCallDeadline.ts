// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as contracts from '@cratis/chronicle.contracts';
import type { TsProtoServiceDefinition } from 'nice-grpc';
import { ComplianceDefinition } from '../compliance/ComplianceContracts.js';
import { EventStoreSubscriptionsDefinition } from '../eventStoreSubscriptions/contracts.js';

export const defaultCallDeadline = 60_000;

export function validatedCallDeadline(value = defaultCallDeadline): number {
    // grpc-js uses a Node timer for the deadline.
    if (value === Infinity) return value;
    if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
        throw new RangeError('defaultCallDeadline must be a positive integer in milliseconds (at most 2147483647), or Infinity.');
    }
    return value;
}

// .NET v19.258.0 excludes startup registration, caller-owned waits, and work that can replay unbounded history.
const exemptions = new Map<TsProtoServiceDefinition, readonly string[]>([
    // The TypeScript preflight owns its connectTimeout and must still fail closed.
    [contracts.ConnectionServiceDefinition, ['checkCompatibility']],
    [contracts.ObserversDefinition, ['waitForCompletion', 'waitForCaughtUp']],
    [contracts.ServerDefinition, ['resetKernelState']],
    [contracts.EventTypesDefinition, ['registerEventTypes', 'registerSingleEventType']],
    [contracts.ReadModelsDefinition, ['registerMany', 'registerSingle', 'getInstanceByKey', 'getAllInstances']],
    [contracts.ProjectionsDefinition, ['register']],
    [contracts.ConstraintsDefinition, ['register']],
    [contracts.EventSourcesDefinition, ['registerEventSources']],
    [contracts.EventStoresDefinition, ['registerDeployment']],
    [contracts.OccurrencesDefinition, ['registerTriggers']],
    [contracts.EventSeedingDefinition, ['seedEvents']],
    [contracts.ReadModelExplorerDefinition, ['allSnapshotsForReadModel']],
    [contracts.EventSequencesDefinition, ['fromSequenceNumber', 'fromSequenceNumberWithErasedProperties', 'forEventSourceIdAndEventTypes', 'closedStreams']],
    [ComplianceDefinition, ['deleteEncryptionKey', 'deleteEncryptionKeyWithCoverage']]
]);

function isService(definition: unknown): definition is TsProtoServiceDefinition {
    return !!definition && typeof definition === 'object' && 'fullName' in definition && 'methods' in definition;
}

/** Installs a native gRPC deadline, without changing cancellation, retries or the resolver policy. */
export function callDeadlineServiceConfig(milliseconds: number): string | undefined {
    if (milliseconds === Infinity) return;
    const exported: unknown[] = Object.values(contracts);
    const definitions = new Map([...exported.filter(isService), ComplianceDefinition, EventStoreSubscriptionsDefinition]
        .map(definition => [definition.fullName, definition]));
    const name = [...definitions.values()].flatMap(definition => Object.entries(definition.methods)
        .filter(([key, method]) => !method.requestStream && !method.responseStream && !exemptions.get(definition)?.includes(key))
        .map(([, method]) => ({ service: definition.fullName, method: method.name })));
    const timeout = { seconds: Math.floor(milliseconds / 1000), nanos: (milliseconds % 1000) * 1_000_000 };
    return JSON.stringify({ methodConfig: [{ name, timeout }] });
}
