// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash } from 'node:crypto';
import { OccurrenceIngressStatus, OccurrenceKind, OccurrenceLeaseResult, OccurrenceState, type ClaimOccurrencesRequest, type ObserveOccurrencesRequest, type RecordLifecycleOccurrenceRequest } from '@cratis/chronicle.contracts';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { ClientArtifactsActivator } from '../../../artifacts/ClientArtifactsActivator.js';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IEventStore } from '../../../IEventStore.js';
import { ChronicleLogLevel } from '../../../logging/ChronicleLogLevel.js';
import type { IChronicleLogger } from '../../../logging/IChronicleLogger.js';
import { RegistrationMode } from '../../../RegistrationMode.js';
import * as occurrences from '../../index.js';
import { noArtifacts } from '../../for_TriggerRegistry/given/an_event_store.js';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { anOccurrence } from '../given/a_kernel_occurrences_service.js';

const transport = vi.hoisted(() => ({
    capability: vi.fn(), record: vi.fn(), claim: vi.fn(), complete: vi.fn(), observe: vi.fn(), register: vi.fn(), registerEventTypes: vi.fn()
}));
vi.mock('../../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        connect = vi.fn();
        disconnect = vi.fn();
        resetChannel = vi.fn();
        server = { getVersionInfo: vi.fn() };
        hasKernelCapability = transport.capability;
        eventStores = { ensureEventStore: async () => ({ IsAuthorized: true }) };
        eventTypes = { registerEventTypes: transport.registerEventTypes };
        occurrences = {
            registerTriggers: transport.register, recordLifecycleOccurrence: transport.record,
            claimOccurrences: transport.claim, observeOccurrences: transport.observe,
            renewOccurrenceLease: vi.fn(), completeOccurrence: transport.complete, failOccurrence: vi.fn()
        };
    }
}));
vi.mock('../../../connection/KernelKeepAlive', () => ({ KernelKeepAlive: class { async start() {} } }));

const ok = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [] };
const shutdownObservation = (request: ObserveOccurrencesRequest) => request.Trigger === 'shutdown' && !request.WakeOnly;

function given({ id, perProcess, allNamespaces, missing, status = OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_Recorded,
    shutdownState = OccurrenceState.Completed, logger, artifactActivator }: {
    id?: string; perProcess?: boolean; allNamespaces?: boolean; missing?: 'capability' | 'RPC'; status?: OccurrenceIngressStatus;
    shutdownState?: OccurrenceState; logger?: IChronicleLogger; artifactActivator?: ClientArtifactsActivator;
} = {}) {
    vi.resetAllMocks();
    transport.capability.mockResolvedValue(missing !== 'capability');
    transport.register.mockResolvedValue({ ...ok, Response: { Registered: true, Errors: [] } });
    transport.registerEventTypes.mockResolvedValue(ok);
    transport.claim.mockResolvedValue({ ...ok, Response: { Claims: [] } });
    transport.complete.mockResolvedValue({ ...ok, Response: { Status: OccurrenceLeaseResult.Updated } });
    transport.record.mockResolvedValue({ ...ok, Response: { Status: status, Id: '', Namespaces: allNamespaces ? ['tenant-a', 'tenant-b'] : [] } });
    transport.observe.mockImplementation(async function* (request: ObserveOccurrencesRequest, { signal }: { signal: AbortSignal }) {
        if (shutdownObservation(request)) {
            const activation = transport.record.mock.calls.at(-1)![0].ActivationId as string;
            const parts = request.ApplicationScope ? ['shutdown', activation] : ['shutdown', activation, request.Namespace];
            const id = createHash('sha256').update(parts.map(part => `${part.length}:${part}|`).join('')).digest('hex').toUpperCase();
            yield { ...ok, Data: [anOccurrence({ Id: id, Trigger: 'shutdown', Kind: OccurrenceKind.Shutdown, State: shutdownState })] };
        }
        if (signal.aborted) return;
        await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
    });

    const { Startup, Shutdown, occurrenceHandler, trigger } = occurrences;
    @trigger('custom-job') class CustomJob {}
    @occurrenceHandler(CustomJob) class CustomJobHandler { handle() {} }
    @occurrenceHandler(Startup) class StartupHandler { handle() {} }
    @occurrenceHandler(Shutdown) class ShutdownHandler { handle() {} }
    const client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
        discoveryPatterns: [], registrationMode: RegistrationMode.Inline, activationId: id, logger, artifactActivator,
        activationScope: perProcess ? 'perProcess' : 'application', lifecycleScope: allNamespaces ? 'allNamespaces' : 'application',
        clientArtifactsProvider: { ...noArtifacts, triggers: [CustomJob], occurrenceHandlers: [StartupHandler, ShutdownHandler, CustomJobHandler] }
    }));
    onTestFinished(() => client.dispose());
    if (missing === 'RPC') Reflect.deleteProperty(Reflect.get(client, '_connection').occurrences, 'recordLifecycleOccurrence');
    return client;
}

describe('recording lifecycle occurrences', () => {
    it.each([false, true])('records startup after registration and delivers once per scope (all namespaces: %s)', async allNamespaces => {
        const client = given({ id: 'deployment-1', allNamespaces, status: OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_AlreadyRecorded });
        await Promise.all([client.getEventStore('store', 'tenant-a'), client.getEventStore('store', 'tenant-b')]);
        expect(transport.record).toHaveBeenCalledExactlyOnceWith({
            EventStore: 'store', ActivationId: 'deployment-1', Kind: OccurrenceKind.Startup, AllNamespaces: allNamespaces
        }, expect.anything());
        expect(transport.register.mock.invocationCallOrder[0]).toBeLessThan(transport.record.mock.invocationCallOrder[0]);
        const claims = () => transport.claim.mock.calls.map(([request]) => [request.Trigger, request.ApplicationScope, request.Namespace]);
        await vi.waitFor(() => expect(claims()).toEqual(expect.arrayContaining(allNamespaces ? [
            ['startup', false, 'tenant-a'], ['startup', false, 'tenant-b'], ['shutdown', false, 'tenant-a'], ['shutdown', false, 'tenant-b']
        ] : [['startup', true, ''], ['shutdown', true, '']])));
        expect(claims().filter(([trigger]) => trigger === 'custom-job')).toHaveLength(2);
        expect(claims()).toHaveLength(allNamespaces ? 6 : 4);
    });

    it.each(['cached', 'opening'] as const)('keeps one wake stream per trigger after evicting a handle (%s)', async state => {
        const client = given({ perProcess: true });
        const registrationStarted = Promise.withResolvers<void>();
        const registration = Promise.withResolvers<object>();
        if (state === 'opening') {
            transport.register.mockImplementationOnce(() => {
                registrationStarted.resolve();
                return registration.promise;
            });
        }
        const wakeStreams = () => transport.observe.mock.calls
            .filter(([request, options]) => request.WakeOnly && !options.signal.aborted)
            .map(([request]) => request.Trigger as string).sort();
        const triggers = ['custom-job', 'shutdown', 'startup'];
        const opening = client.getEventStore('store', 'tenant-a');
        try {
            if (state === 'opening') await registrationStarted.promise;
            else {
                await opening;
                await vi.waitFor(() => expect(wakeStreams()).toEqual(triggers));
            }

            client.evictEventStores();
            if (state === 'cached') expect(wakeStreams()).toEqual(['shutdown', 'startup']);
            const replacement = await client.getEventStore('store', 'tenant-a');
            registration.resolve({ ...ok, Response: { Registered: true, Errors: [] } });
            expect(replacement).not.toBe(await opening);
            await vi.waitFor(() => expect(wakeStreams()).toEqual(triggers));
            if (state === 'opening') {
                expect(transport.observe.mock.calls.filter(([request]) => request.Trigger === 'custom-job')).toHaveLength(1);
            }

            await client.stopActivation();
            expect(transport.record.mock.calls.map(([request]) => request.Kind)).toEqual([OccurrenceKind.Startup, OccurrenceKind.Shutdown]);
        } finally {
            registration.resolve({ ...ok, Response: { Registered: true, Errors: [] } });
            await Promise.allSettled([opening]);
        }
    });

    it('records an explicit shutdown and does not record another on dispose', async () => {
        const client = given({ id: 'deployment' });
        const store = await client.getEventStore('store');
        await store.occurrences.endActivation!('activation-to-end');
        client.dispose();
        expect(transport.record.mock.calls.map(([request]: [RecordLifecycleOccurrenceRequest]) => [request.Kind, request.ActivationId]))
            .toEqual([[OccurrenceKind.Startup, 'deployment'], [OccurrenceKind.Shutdown, 'activation-to-end']]);
    });

    it('reuses the process activation identity and observes its completed shutdown', async () => {
        const client = given({ perProcess: true });
        await client.getEventStore('store');
        await client.getEventStore('other-store');
        await client.stopActivation();
        const ids = transport.record.mock.calls.map(([request]: [RecordLifecycleOccurrenceRequest]) => request.ActivationId);
        expect(ids).toHaveLength(4);
        expect(ids[0]).not.toBe('');
        expect(new Set(ids).size).toBe(1);
        expect(transport.observe.mock.calls.filter(([request]: [ObserveOccurrencesRequest]) => shutdownObservation(request))).toHaveLength(2);
    });

    it('disposes only the stores opened for lifecycle fan-out when the process activation stops', async () => {
        const stores = new Map<string, IEventStore>();
        const client = given({ perProcess: true, allNamespaces: true, artifactActivator: (type, { eventStore }) => {
            stores.set(eventStore.namespace.value, eventStore);
            return { instance: new type() };
        } });
        const unclaimed = new Set(['tenant-a', 'tenant-b']);
        transport.claim.mockImplementation(async ({ Namespace, Trigger }: ClaimOccurrencesRequest) => ({
            ...ok,
            Response: { Claims: Trigger === 'startup' && unclaimed.delete(Namespace)
                ? [aClaim({ Kind: OccurrenceKind.Startup, Trigger, Payload: '{}' })] : [] }
        }));
        const opened = await client.getEventStore('store', 'tenant-a');
        await vi.waitFor(() => expect(transport.complete).toHaveBeenCalledTimes(2));
        expect(stores.get('tenant-a')).toBe(opened);
        const scoped = stores.get('tenant-b')!;

        await client.stopActivation();

        await expect(scoped.occurrences.endActivation!('standalone-activation')).rejects.toMatchObject({ name: 'AbortError' });
        await expect(opened.occurrences.endActivation!('standalone-activation')).resolves.toBeUndefined();
    });

    it.each([
        [OccurrenceState.Quarantined, 'Quarantined'],
        [OccurrenceState.Skipped, 'Skipped']
    ] as const)('finishes shutdown in state %s without an abort signal', async (shutdownState, state) => {
        const log = vi.fn();
        const client = given({ perProcess: true, shutdownState, logger: { log } });
        await client.getEventStore('store');

        await expect(client.stopActivation()).resolves.toBeUndefined();

        expect(log).toHaveBeenCalledWith(expect.objectContaining({
            level: ChronicleLogLevel.Warn,
            attributes: expect.objectContaining({ eventStore: 'store', state })
        }));
    });

    it.each(['host abort', 'dispose', 'terminal failure'] as const)('ends a blocked shutdown observation on %s', async ending => {
        const client = given({ perProcess: true });
        const { promise: watching, resolve: watchingStarted } = Promise.withResolvers<AbortSignal>();
        const closed = vi.fn();
        const observe = transport.observe.getMockImplementation()!;
        transport.observe.mockImplementation(async function* (request: ObserveOccurrencesRequest, options: { signal: AbortSignal }) {
            if (!shutdownObservation(request)) {
                yield* observe(request, options);
                return;
            }
            watchingStarted(options.signal);
            try {
                if (!options.signal.aborted) await new Promise<void>(resolve => options.signal.addEventListener('abort', () => resolve(), { once: true }));
            } finally {
                closed();
            }
        });
        await client.getEventStore('store');
        const host = new AbortController();
        const stopped = client.stopActivation(host.signal);
        const signal = await watching;
        const failure = new Error('Connection cannot recover');
        const outcome = ending === 'terminal failure' ? expect(stopped).rejects.toBe(failure) : expect(stopped).rejects.toMatchObject({ name: 'AbortError' });
        if (ending === 'dispose') client.dispose();
        else if (ending === 'host abort') host.abort();
        else await (Reflect.get(client, '_lifecycle') as ConnectionLifecycle).failed(failure, vi.fn());
        await outcome;
        expect(signal.aborted).toBe(true);
        expect(closed).toHaveBeenCalledTimes(1);
    });

    it.each([undefined, '\u0085'])('refuses a missing or blank application activation before registration (%s)', async id => {
        const client = given({ id });
        await expect(client.getEventStore('store')).rejects.toBeInstanceOf(occurrences.ActivationIdRequired);
        expect(transport.register).not.toHaveBeenCalled();
        expect(transport.registerEventTypes).not.toHaveBeenCalled();
    });

    it.each(['capability', 'RPC'] as const)('refuses an unavailable lifecycle %s before registration', async missing => {
        const client = given({ id: 'activation', missing });
        await expect(client.getEventStore('store')).rejects.toBeInstanceOf(occurrences.OccurrencesNotSupported);
        expect(transport.register).not.toHaveBeenCalled();
        expect(transport.registerEventTypes).not.toHaveBeenCalled();
    });

    it('refuses an activation the kernel has not accepted', async () => {
        const client = given({ id: 'activation', status: OccurrenceIngressStatus.OccurrenceIdConflict });
        await expect(client.getEventStore('store')).rejects.toBeInstanceOf(occurrences.TriggerNotValid);
        expect(transport.claim.mock.calls.some(([request]) => request.Trigger === 'startup')).toBe(false);
    });
});
