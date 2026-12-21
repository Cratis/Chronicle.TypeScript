// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EffectOutcome as ContractEffectOutcome,
    EffectReceiptStatus as ContractEffectReceiptStatus,
    OccurrenceKind as ContractOccurrenceKind,
    type EffectReceipt as ContractEffectReceipt,
    type EffectReceiptRecordResponse,
    type OccurrencesClient
} from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import { ClientError, Status } from 'nice-grpc-common';
import { DefaultClientArtifactsProvider } from '../artifacts/DefaultClientArtifactsProvider.js';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import { ensureCommandResponse, ensureQuerySuccess } from '../connection/callResults.js';
import { Appended } from './Appended.js';
import { EffectKey } from './EffectKey.js';
import type { EffectOutcome } from './EffectOutcome.js';
import type { EffectReceipt } from './EffectReceipt.js';
import { EffectReceiptMissing } from './EffectReceiptMissing.js';
import { EffectReceiptNotValid } from './EffectReceiptNotValid.js';
import { EffectReceiptResponseTooLarge } from './EffectReceiptResponseTooLarge.js';
import type { EffectReceiptResult } from './EffectReceiptResult.js';
import { EffectReceiptsNotSupported } from './EffectReceiptsNotSupported.js';
import { EffectReceiptStatus } from './EffectReceiptStatus.js';
import type { IOccurrences } from './IOccurrences.js';
import { OccurrenceDelivery, type OccurrenceDeliveryHost } from './OccurrenceDelivery.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import type { OccurrenceLifecycle } from './OccurrenceLifecycle.js';
import { Shutdown } from './Shutdown.js';
import { ActivationIdRequired } from './ActivationIdRequired.js';
import { requireActivationId } from './lifecycleIdentity.js';
import { recordLifecycle } from './lifecycleRequests.js';
import { NoEvents } from './NoEvents.js';
import type { ObserveOccurrencesOptions } from './ObserveOccurrencesOptions.js';
import type { OccurrenceRecordResult } from './OccurrenceRecordResult.js';
import { toRecordStatus, toSnapshot } from './occurrenceReplies.js';
import { requireTrigger, toLimit, toRecordedTrigger } from './occurrenceRequests.js';
import type { OccurrenceSnapshot } from './OccurrenceSnapshot.js';
import { OccurrencesNotSupported } from './OccurrencesNotSupported.js';
import { Refused } from './Refused.js';
import { TriggerNotValid } from './TriggerNotValid.js';
import { TriggerRegistry } from './TriggerRegistry.js';
import { abandoned, unlessAborted } from './unlessAborted.js';

/** The kernel capability that advertises effect receipts. */
export const effectReceiptsCapability = 'effect-receipts';

/** The kernel capability that advertises occurrences. */
export const occurrencesCapability = 'occurrences';


const maximumResponseBytes = 64 * 1024;
const maximumEpoch = 2n ** 63n - 1n;

// The characters .NET char.IsWhiteSpace accepts, so a key the .NET client calls blank is blank here too.
const dotNetWhiteSpace = /^[\t\n\v\f\r\u0085\p{Zs}\p{Zl}\p{Zp}]*$/u;

/** The part of a Chronicle connection the occurrences service uses. */
export interface OccurrencesConnection {
    readonly occurrences: Pick<OccurrencesClient,
        'getEffectReceipt' | 'recordEffectReceipt' | 'recordOccurrence' | 'getOccurrence' | 'observeOccurrences'> &
        Partial<Pick<OccurrencesClient, 'registerTriggers' | 'retryQuarantinedOccurrence' | 'claimOccurrences' | 'renewOccurrenceLease' |
            'completeOccurrence' | 'failOccurrence' | 'recordLifecycleOccurrence'>>;
    hasKernelCapability(capability: string): Promise<boolean>;
}

/** Represents an implementation of {@link IOccurrences} for one event store and namespace. */
export class Occurrences implements IOccurrences {
    private readonly _triggers: TriggerRegistry;
    private readonly _delivery: OccurrenceDelivery;
    private _lifecycle?: () => OccurrenceLifecycle;
    private _lifecycleStore?: (scope: OccurrenceDeliveryScope) => ReturnType<OccurrenceDeliveryHost['store']>;
    private readonly _disposal = new AbortController();

    /**
     * Creates a new {@link Occurrences}.
     * @param _eventStore - The event store the receipts belong to.
     * @param _namespace - The namespace the receipts belong to.
     * @param _connection - The Chronicle connection.
     * @param artifacts - Provides the trigger contracts and handler declarations.
     * @param host - Hosts handler delivery; without it triggers are registered and nothing is delivered.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: OccurrencesConnection,
        artifacts: IClientArtifactsProvider = DefaultClientArtifactsProvider.default,
        host?: OccurrenceDeliveryHost
    ) {
        this._triggers = new TriggerRegistry(_eventStore, artifacts);
        this._delivery = new OccurrenceDelivery(_eventStore, _namespace, _connection, this._triggers, host);
    }

    /** @internal Shares lifecycle recording and workers across namespace handles. */
    configureLifecycle(lifecycle: () => OccurrenceLifecycle,
        scopedStore: (scope: OccurrenceDeliveryScope) => ReturnType<OccurrenceDeliveryHost['store']>): void {
        this._lifecycle = lifecycle;
        this._lifecycleStore = scopedStore;
    }

    /** @internal Validates the trigger declarations for inline artifact registration. */
    discover(): void {
        this._triggers.discover();
        if (this._triggers.hasLifecycleHandlers) {
            if (!this._lifecycle) throw new ActivationIdRequired();
            this._lifecycle().validate();
        }
    }

    /** @internal Refuses hosted handlers the kernel or connection cannot deliver to; call before any registration write. */
    async requireDelivery(): Promise<void> {
        if (this._triggers.hasLifecycleHandlers) await this._lifecycle?.().requireSupport();
        await this._delivery.require();
    }

    /** @internal Records startup only after successful registration. */
    async startActivation(): Promise<void> {
        if (this._disposal.signal.aborted) return;
        const lifecycleStore = this._lifecycleStore;
        if (!lifecycleStore || !this._delivery.hostsLifecycle) return;
        await this._lifecycle?.().start({
            hasShutdownHandler: this._triggers.handlers.has(Shutdown),
            workers: scope => this._delivery.lifecycleWorkers(scope, () => lifecycleStore(scope))
        });
    }

    /** @inheritdoc */
    async endActivation(activationId: string): Promise<void> {
        const signal = this._disposal.signal;
        signal.throwIfAborted();
        if (this._lifecycle) return this._lifecycle().endActivation(activationId, signal);
        await recordLifecycle(this._connection, {
            EventStore: this._eventStore, ActivationId: requireActivationId(activationId), Kind: ContractOccurrenceKind.Shutdown, AllNamespaces: false
        }, signal);
    }

    /** @internal Registers the discovered trigger contracts. */
    async register(): Promise<void> {
        await this._triggers.register(async request => {
            await this.requireCapability(occurrencesCapability, OccurrencesNotSupported);
            const occurrences = this._connection.occurrences;
            const { registerTriggers } = occurrences;
            if (!registerTriggers) throw new OccurrencesNotSupported();
            return this.call(OccurrencesNotSupported, () => registerTriggers.call(occurrences, request));
        });
    }

    /** @internal Starts ordinary occurrence delivery after startup succeeds. */
    startDelivery(): Promise<void> {
        return this._delivery.start();
    }

    /** @internal Stops this handle's ordinary delivery without ending the shared activation. */
    stopDelivery(): void {
        this._delivery.dispose();
    }

    /** @internal Stops delivering to handlers permanently. */
    dispose(): void {
        this._disposal.abort();
        this.stopDelivery();
    }

    /** @inheritdoc */
    record(trigger: string, payload: unknown, idempotencyId: string): Promise<OccurrenceRecordResult>;
    /**
     * Records an instance of a discovered trigger class using its declared identity.
     * @param trigger - The payload to serialize as JSON, without personal data or secrets.
     * @param idempotencyId - The stable ingress identity, reused on retries.
     * @returns The durable ingress outcome.
     * @throws {@link TriggerNotValid} when the trigger type was not discovered or the payload or identity is invalid.
     */
    record(trigger: object, idempotencyId: string): Promise<OccurrenceRecordResult>;
    async record(trigger: string | object, payloadOrIdempotencyId: unknown, idempotencyId?: string): Promise<OccurrenceRecordResult> {
        if (typeof trigger === 'string') return this.recordTrigger(trigger, payloadOrIdempotencyId, idempotencyId!);
        const { Id } = this._triggers.get(Object.getPrototypeOf(trigger)?.constructor);
        return this.recordTrigger(Id, trigger, payloadOrIdempotencyId as string);
    }

    private async recordTrigger(trigger: string, payload: unknown, idempotencyId: string): Promise<OccurrenceRecordResult> {
        const serialized = toRecordedTrigger(trigger, payload, idempotencyId);
        await this.requireCapability(occurrencesCapability, OccurrencesNotSupported);
        const result = ensureCommandResponse('Occurrences.RecordOccurrence', await this.call(OccurrencesNotSupported, () => this._connection.occurrences.recordOccurrence({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Trigger: trigger,
            IdempotencyId: idempotencyId,
            Payload: serialized,
            Kind: ContractOccurrenceKind.Application,
            ApplicationScope: false
        })));
        if (result === undefined) throw new TriggerNotValid('The kernel did not return the occurrence ingress outcome.');
        if (dotNetWhiteSpace.test(result.Id)) throw new TriggerNotValid('The kernel did not return the identity of the occurrence.');

        return { id: result.Id, status: toRecordStatus(result.Status) };
    }

    /** @inheritdoc */
    async retryQuarantined(trigger: string | Constructor, occurrenceId: string): Promise<boolean> {
        const id = typeof trigger === 'string' ? trigger : this._triggers.get(trigger).Id;
        requireTrigger(id);
        await this.requireCapability(occurrencesCapability, OccurrencesNotSupported);
        const occurrences = this._connection.occurrences;
        const { retryQuarantinedOccurrence } = occurrences;
        if (!retryQuarantinedOccurrence) throw new OccurrencesNotSupported();
        return ensureCommandResponse('Occurrences.RetryQuarantinedOccurrence', await this.call(OccurrencesNotSupported,
            () => retryQuarantinedOccurrence.call(occurrences, {
                EventStore: this._eventStore,
                Namespace: this._namespace,
                Trigger: id,
                OccurrenceId: occurrenceId,
                ApplicationScope: false
            })));
    }

    /** @inheritdoc */
    async getOccurrence(id: string): Promise<OccurrenceSnapshot | undefined> {
        await this.requireCapability(occurrencesCapability, OccurrencesNotSupported);
        const snapshot = ensureQuerySuccess('Occurrences.GetOccurrence', await this.call(OccurrencesNotSupported, () => this._connection.occurrences.getOccurrence({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            OccurrenceId: id,
            ApplicationScope: false
        })));

        // Query envelopes normalize an absent occurrence to its empty wire shape.
        if (snapshot === undefined || snapshot.Id === '') return undefined;
        if (snapshot.Id !== id) throw new TriggerNotValid('The kernel returned another occurrence than the one requested.');
        return toSnapshot(snapshot);
    }

    /** @inheritdoc */
    observeOccurrences(trigger: string, options?: ObserveOccurrencesOptions): AsyncIterable<OccurrenceSnapshot[]> {
        requireTrigger(trigger);
        const limit = toLimit(options?.limit);
        const cancellation = new AbortController();
        const callerSignal = options?.signal;
        const signal = callerSignal ? AbortSignal.any([callerSignal, cancellation.signal]) : cancellation.signal;
        const observation = this.observe(trigger, limit, signal);
        const close = observation.return.bind(observation);
        observation.return = value => {
            // Abort before the generator queues its return behind any pending read.
            cancellation.abort();
            return close(value);
        };
        return observation;
    }

    private async *observe(trigger: string, limit: number, signal: AbortSignal): AsyncGenerator<OccurrenceSnapshot[], void, unknown> {
        if (!await this.occurrencesSupportedUnlessAborted(signal) || signal.aborted) return;
        const stream = this._connection.occurrences.observeOccurrences({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Trigger: trigger,
            ApplicationScope: false,
            WakeOnly: false,
            Limit: limit
        }, { signal });
        try {
            for await (const result of stream) {
                yield ensureQuerySuccess('Occurrences.ObserveOccurrences', result).map(toSnapshot);
            }
        } catch (error) {
            if (!signal.aborted) throw toObservationFailure(error);
        }
    }

    /** @inheritdoc */
    async getEffectReceipt(key: EffectKey): Promise<EffectReceipt | undefined> {
        toEffectReceiptContract(key);
        await this.requireCapability(effectReceiptsCapability, EffectReceiptsNotSupported);
        const receipt = ensureQuerySuccess('Occurrences.GetEffectReceipt', await this.call(EffectReceiptsNotSupported, () => this._connection.occurrences.getEffectReceipt({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            OccurrenceId: key.occurrence,
            EffectKey: key.name
        })));

        // Query envelopes normalize an absent receipt to its empty wire shape.
        return receipt === undefined || receipt.Id === '' ? undefined : toClientEffectReceipt(key, receipt);
    }

    /** @inheritdoc */
    async recordEffectReceipt(key: EffectKey, outcome: EffectOutcome, response?: unknown): Promise<EffectReceiptResult> {
        const receipt = toEffectReceiptContract(key, response);
        const recorded = toRecordedOutcome(outcome);
        await this.requireCapability(effectReceiptsCapability, EffectReceiptsNotSupported);
        const result = ensureCommandResponse('Occurrences.RecordEffectReceipt', await this.call(EffectReceiptsNotSupported, () => this._connection.occurrences.recordEffectReceipt({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            EffectReceipt: receipt,
            ...recorded
        })));
        // A successful command always carries its response; a reply without one cannot be a receipt.
        if (result === undefined) throw new EffectReceiptMissing();

        return { status: toStatus(result.Status), receipt: toClientEffectReceipt(key, result.Receipt) };
    }

    // False when the signal aborts first; the shared capability check keeps running for its other callers.
    private async occurrencesSupportedUnlessAborted(signal: AbortSignal): Promise<boolean> {
        if (signal.aborted) return false;
        const supported = await unlessAborted(this._connection.hasKernelCapability(occurrencesCapability), signal);
        // The signal can abort after the check settles but before this continuation runs.
        if (supported === abandoned || signal.aborted) return false;
        if (!supported) throw new OccurrencesNotSupported();
        return true;
    }

    private async requireCapability(capability: string, notSupported: new () => Error): Promise<void> {
        if (!await this._connection.hasKernelCapability(capability)) throw new notSupported();
    }

    private async call<T>(notSupported: new () => Error, action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new notSupported();
            throw error;
        }
    }
}

function toObservationFailure(error: unknown): unknown {
    return error instanceof ClientError && error.code === Status.UNIMPLEMENTED ? new OccurrencesNotSupported() : error;
}

/** @internal Validates and serializes an effect receipt for either receipt write path. */
export function toEffectReceiptContract(key: EffectKey, response?: unknown): ContractEffectReceipt {
    requireValidKey(key);
    return { OccurrenceId: key.occurrence, EffectKey: key.name, Epoch: key.writtenBy.epoch, Response: serializeResponse(response) };
}

function requireValidKey(key: EffectKey): void {
    const named = !dotNetWhiteSpace.test(key.occurrence) && !dotNetWhiteSpace.test(key.name);
    if (!named || key.writtenBy.occurrenceId !== key.occurrence) {
        throw new EffectReceiptNotValid('The occurrence and effect name must be specified and the writing lease must identify that occurrence.');
    }
    requireValidEpoch(key.writtenBy.epoch);
}

function requireValidEpoch(epoch: bigint): void {
    if (epoch < 0n) throw new EffectReceiptNotValid('The lease epoch must not be negative.');
    if (epoch > maximumEpoch) throw new EffectReceiptNotValid('The lease epoch must fit in a signed 64-bit integer.');
}

function toRecordedOutcome(outcome: unknown): { Outcome: ContractEffectOutcome; Reasons: string[] } {
    if (NoEvents.is(outcome)) return { Outcome: ContractEffectOutcome.NoEvents, Reasons: [] };
    if (Refused.is(outcome)) {
        const reasons: unknown = outcome.reasons;
        if (!Array.isArray(reasons) || !reasons.every(reason => typeof reason === 'string')) {
            throw new EffectReceiptNotValid('The refusal reasons must be a list of strings.');
        }
        return { Outcome: ContractEffectOutcome.Refused, Reasons: [...reasons] };
    }
    throw new EffectReceiptNotValid('Receipt-only recording accepts NoEvents or Refused, never Appended.');
}

function serializeResponse(response: unknown): string {
    if (response === undefined) return '';
    const json = stringify(response);
    if (json === undefined) throw new EffectReceiptNotValid('The response must be serializable as JSON.');
    if (Buffer.byteLength(json, 'utf8') > maximumResponseBytes) throw new EffectReceiptResponseTooLarge();
    return json;
}

// Circular values, BigInt values and throwing toJSON methods make JSON.stringify throw.
function stringify(response: unknown): string | undefined {
    try {
        return JSON.stringify(response);
    } catch {
        throw new EffectReceiptNotValid('The response must be serializable as JSON.');
    }
}

function parseResponse(response: string): unknown {
    if (response === '') return undefined;
    try {
        return JSON.parse(response);
    } catch {
        throw new EffectReceiptNotValid('The kernel returned a response that is not JSON.');
    }
}

function toStatus(status: ContractEffectReceiptStatus): EffectReceiptStatus {
    switch (status) {
        case ContractEffectReceiptStatus.EFFECT_RECEIPT_STATUS_Recorded: return EffectReceiptStatus.recorded;
        case ContractEffectReceiptStatus.EFFECT_RECEIPT_STATUS_AlreadyRecorded: return EffectReceiptStatus.alreadyRecorded;
        default: throw new EffectReceiptNotValid('The kernel returned an unknown receipt status.');
    }
}

/** @internal Maps a durable receipt, verifying that it belongs to the requested effect. */
export function toClientEffectReceipt(key: EffectKey, receipt: EffectReceiptRecordResponse | undefined): EffectReceipt {
    if (receipt === undefined) throw new EffectReceiptMissing();
    if (!identifies(key, receipt)) {
        throw new EffectReceiptNotValid('The returned receipt does not identify the requested effect.');
    }
    const writtenBy = { occurrenceId: receipt.OccurrenceId, epoch: receipt.Epoch };

    return {
        key: new EffectKey(key.occurrence, key.name, writtenBy),
        outcome: toOutcome(receipt),
        response: parseResponse(receipt.Response),
        writtenBy,
        recordedAt: new Date(receipt.RecordedAt?.Value ?? 0)
    };
}

function identifies(key: EffectKey, receipt: EffectReceiptRecordResponse): boolean {
    return receipt.Id === key.value && receipt.OccurrenceId === key.occurrence && receipt.Epoch >= 0n;
}

function toOutcome(receipt: EffectReceiptRecordResponse): EffectOutcome {
    switch (receipt.Outcome) {
        case ContractEffectOutcome.Appended: return toAppended(receipt);
        case ContractEffectOutcome.NoEvents: return new NoEvents();
        case ContractEffectOutcome.Refused: return new Refused([...receipt.Reasons]);
        default: throw unknownOutcome();
    }
}

// The generated decoder reads omitted positions as zero, which is also a valid position.
function toAppended({ EventSequenceId: sequence, FirstSequenceNumber: first, LastSequenceNumber: last }: EffectReceiptRecordResponse): Appended {
    if (dotNetWhiteSpace.test(sequence)) throw unknownOutcome();
    return new Appended(sequence, first, last);
}

function unknownOutcome(): EffectReceiptNotValid {
    return new EffectReceiptNotValid('The kernel returned an unknown or incomplete outcome.');
}
