// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, Guid, type Constructor } from '@cratis/fundamentals';
import type { AppendManyResponse, ProjectionDefinition, ReadModelDefinition } from '@cratis/chronicle.contracts';
import { vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../../connection/ChronicleConnection.js';
import type { EventEnrichmentProvider } from '../../../../eventSequences/EventEnrichmentProvider.js';
import { EventSequence } from '../../../../eventSequences/EventSequence.js';
import { EventSequenceId } from '../../../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../../../eventSequences/EventSequenceNumber.js';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { Projections } from '../../../../projections/Projections.js';
import { fromEvent } from '../../../../projections/modelBound/fromEvent.js';
import { setFrom } from '../../../../projections/modelBound/setFrom.js';
import type { IUnitOfWorkManager } from '../../../../transactions/IUnitOfWorkManager.js';
import { DecisionReads } from '../../DecisionReads.js';

@eventType('balance-changed-for-decisions')
export class BalanceChanged { @field(Number) balance = 0; }

@eventType('account-closed-for-decisions')
export class AccountClosed { @field(Number) balance = 0; }

@fromEvent(BalanceChanged)
export class Account {
    @field(String) id = '';
    @setFrom(BalanceChanged) @field(Number) balance = 0;
}

export class Closure {
    @field(String) id = '';
    @field(Number) balance = 0;
}

export class GuidAccount {
    @field(Guid) id = Guid.empty;
    @field(Number) balance = 0;
}

export const unavailable = EventSequenceNumber.unset.value;

export function decisionReadsContext() {
    const artifacts: IClientArtifactsProvider = {
        eventTypes: [BalanceChanged, AccountClosed], readModels: [Account], projections: [], reducers: [], reactors: [],
        seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
    const definitions = new Map<string, ProjectionDefinition>();
    const models = new Map<string, ReadModelDefinition>();
    const projectionDefinitions = vi.fn(async () => ({ items: [...definitions.values()] }));
    const readModelDefinitions = vi.fn(async () => ({ ReadModels: [...models.values()] }));
    let boundary = 4n;
    let last = 2n;
    const tail = vi.fn(async (request: { EventSourceId?: string }) => ({ Data: { SequenceNumber: request.EventSourceId ? last : boundary } }));
    const fold = vi.fn(async (_request: { ReadModelKey: string; SessionId: string }) => ({ LastHandledEventSequenceNumber: last, ReadModel: '{"balance":3}' }));
    const dehydrate = vi.fn(async (_request: { SessionId: string }) => {});
    const append = vi.fn(async (_request: { Events: object[]; ConcurrencyScopes: object[]; Schedules?: object[] }): Promise<{
        Response: Pick<AppendManyResponse, 'SequenceNumbers' | 'IsSuccess'> & { ConcurrencyViolations?: Partial<AppendManyResponse['ConcurrencyViolations'][number]>[] };
    }> => ({ Response: { SequenceNumbers: [], IsSuccess: true } }));
    const appendAfterReconnect = vi.fn(async (_request: object) => ({ Response: { SequenceNumbers: [], IsSuccess: true } }));
    const appendOnce = vi.fn(async (_request: {
        Events: { IdempotencyKey: string }[]; ConcurrencyScopes: object[];
    }): Promise<{ Response: object }> => ({ Response: { SequenceNumbers: [], Outcomes: [], IsSuccess: true } }));
    const hasKernelCapability = vi.fn(async (_capability: string) => true);
    const connection = {
        transportGeneration: 1,
        hasKernelCapability,
        projections: {
            register: async ({ Projections }: { Projections: ProjectionDefinition[] }) => {
                for (const projection of Projections) definitions.set(projection.Identifier, projection);
                return {};
            },
            getAllDefinitions: projectionDefinitions
        },
        readModels: {
            registerMany: async ({ ReadModels }: { ReadModels: ReadModelDefinition[] }) => {
                for (const model of ReadModels) models.set(model.Type!.Identifier, model);
                return {};
            },
            getDefinitions: readModelDefinitions, getInstanceByKey: fold, dehydrateSession: dehydrate
        },
        eventSequences: { tailSequenceNumber: tail, appendManyForEventSources: append, appendManyOnce: appendOnce }
    } as unknown as ChronicleConnection;
    const projections = new Projections('store', 'ns', connection, artifacts, 'sink');
    const reader = (store = 'store', namespace = 'ns', manager?: IUnitOfWorkManager) =>
        new DecisionReads(store, namespace, connection, artifacts, projections, manager);
    const sequence = (id = EventSequenceId.eventLog, store = 'store', namespace = 'ns', enrichment: EventEnrichmentProvider[] = []) =>
        new EventSequence(id, store, namespace, connection, {} as IUnitOfWorkManager, undefined, undefined, undefined, enrichment);
    const registerFor = <T extends { balance: number }>(type: Constructor<T>) => projections.registerFor(type, builder =>
        builder.from(AccountClosed, from => from.set(model => model.balance).to(event => event.balance)));
    return {
        artifacts, projections, models, definitions, reader, sequence, registerFor, readModelDefinitions, projectionDefinitions, tail, fold, dehydrate, append, appendAfterReconnect,
        appendOnce, hasKernelCapability,
        setFoldPosition(log: bigint, matching: bigint) { boundary = log; last = matching; },
        reconnect() {
            const reconnected = connection as unknown as { transportGeneration: number; eventSequences: object };
            reconnected.transportGeneration++;
            reconnected.eventSequences = { tailSequenceNumber: tail, appendManyForEventSources: appendAfterReconnect };
        }
    };
}
