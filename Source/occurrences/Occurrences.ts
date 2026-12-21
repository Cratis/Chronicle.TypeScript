// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EffectOutcome as ContractEffectOutcome,
    EffectReceiptStatus as ContractEffectReceiptStatus,
    type EffectReceipt as ContractEffectReceipt
} from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { ensureCommandResponse, ensureQuerySuccess } from '../connection/callResults.js';
import { Appended } from './Appended.js';
import type { EffectReceiptWire, OccurrencesWithReceiptPresenceClient } from './contracts.js';
import { EffectKey } from './EffectKey.js';
import type { EffectOutcome } from './EffectOutcome.js';
import type { EffectReceipt } from './EffectReceipt.js';
import { EffectReceiptNotValid } from './EffectReceiptNotValid.js';
import { EffectReceiptResponseTooLarge } from './EffectReceiptResponseTooLarge.js';
import type { EffectReceiptResult } from './EffectReceiptResult.js';
import { EffectReceiptsNotSupported } from './EffectReceiptsNotSupported.js';
import { EffectReceiptStatus } from './EffectReceiptStatus.js';
import type { IOccurrences } from './IOccurrences.js';
import { NoEvents } from './NoEvents.js';
import { Refused } from './Refused.js';

/** The kernel capability that advertises effect receipts. */
export const effectReceiptsCapability = 'effect-receipts';

const maximumResponseBytes = 64 * 1024;
const maximumEpoch = 2n ** 63n - 1n;

// The characters .NET char.IsWhiteSpace accepts, so a key the .NET client calls blank is blank here too.
const dotNetWhiteSpace = /^[\t\n\v\f\r\u0085\p{Zs}\p{Zl}\p{Zp}]*$/u;

/** The part of a Chronicle connection the occurrences service uses. */
export interface OccurrencesConnection {
    readonly occurrences: Pick<OccurrencesWithReceiptPresenceClient, 'getEffectReceipt' | 'recordEffectReceipt'>;
    hasKernelCapability(capability: string): Promise<boolean>;
}

/** Represents an implementation of {@link IOccurrences} for one event store and namespace. */
export class Occurrences implements IOccurrences {
    /**
     * Creates a new {@link Occurrences}.
     * @param _eventStore - The event store the receipts belong to.
     * @param _namespace - The namespace the receipts belong to.
     * @param _connection - The Chronicle connection.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: OccurrencesConnection
    ) {}

    /** @inheritdoc */
    async getEffectReceipt(key: EffectKey): Promise<EffectReceipt | undefined> {
        toContract(key);
        await this.requireSupport();
        const receipt = ensureQuerySuccess('Occurrences.GetEffectReceipt', await this.call(() => this._connection.occurrences.getEffectReceipt({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            OccurrenceId: key.occurrence,
            EffectKey: key.name
        })));

        // Query envelopes normalize an absent receipt to its empty wire shape.
        return receipt === undefined || receipt.Id === '' ? undefined : toClient(key, receipt);
    }

    /** @inheritdoc */
    async recordEffectReceipt(key: EffectKey, outcome: EffectOutcome, response?: unknown): Promise<EffectReceiptResult> {
        const receipt = toContract(key, response);
        const recorded = toRecordedOutcome(outcome);
        await this.requireSupport();
        const result = ensureCommandResponse('Occurrences.RecordEffectReceipt', await this.call(() => this._connection.occurrences.recordEffectReceipt({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            EffectReceipt: receipt,
            ...recorded
        })));
        // A successful command always carries its response; a reply without one cannot be a receipt.
        if (result === undefined) throw new EffectReceiptNotValid('The kernel did not return the recorded receipt.');

        return { status: toStatus(result.Status), receipt: toClient(key, result.Receipt) };
    }

    private async requireSupport(): Promise<void> {
        if (!await this._connection.hasKernelCapability(effectReceiptsCapability)) throw new EffectReceiptsNotSupported();
    }

    private async call<T>(action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new EffectReceiptsNotSupported();
            throw error;
        }
    }
}

function toContract(key: EffectKey, response?: unknown): ContractEffectReceipt {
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

function parseResponse(response: string | undefined): unknown {
    if (response === undefined || response === '') return undefined;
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

function toClient(key: EffectKey, receipt: EffectReceiptWire | undefined): EffectReceipt {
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

function identifies(key: EffectKey, receipt: EffectReceiptWire | undefined): receipt is EffectReceiptWire {
    return receipt !== undefined && receipt.Id === key.value && receipt.OccurrenceId === key.occurrence && receipt.Epoch >= 0n;
}

function toOutcome(receipt: EffectReceiptWire): EffectOutcome {
    switch (receipt.Outcome) {
        case ContractEffectOutcome.Appended: return toAppended(receipt);
        case ContractEffectOutcome.NoEvents: return new NoEvents();
        case ContractEffectOutcome.Refused: return new Refused([...receipt.Reasons]);
        default: throw unknownOutcome();
    }
}

// A zero position is valid; only a sequence or position the kernel did not send makes the outcome incomplete.
function toAppended({ EventSequenceId: sequence, FirstSequenceNumber: first, LastSequenceNumber: last }: EffectReceiptWire): Appended {
    if (sequence === undefined || first === undefined || last === undefined) throw unknownOutcome();
    return new Appended(sequence, first, last);
}

function unknownOutcome(): EffectReceiptNotValid {
    return new EffectReceiptNotValid('The kernel returned an unknown or incomplete outcome.');
}
