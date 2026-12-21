// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BinaryReader, WireType } from '@bufbuild/protobuf/wire';
import {
    CommandResultRecordEffectReceiptResponse,
    OccurrencesDefinition,
    QueryResultEffectReceiptRecordResponse,
    type EffectReceiptRecordResponse,
    type OccurrencesClient,
    type RecordEffectReceiptResponse
} from '@cratis/chronicle.contracts';

/**
 * An effect receipt as the kernel sent it. The kernel declares the event sequence, its bounds and the response
 * nullable; generated contracts decode an absent value as empty or zero, so these are undefined when they were absent.
 */
export type EffectReceiptWire = Omit<EffectReceiptRecordResponse, 'EventSequenceId' | 'FirstSequenceNumber' | 'LastSequenceNumber' | 'Response'> & {
    EventSequenceId?: string;
    FirstSequenceNumber?: bigint;
    LastSequenceNumber?: bigint;
    Response?: string;
};

/** The query envelope of a looked-up effect receipt, keeping which nullable receipt fields were present. */
export type EffectReceiptQueryResult = Omit<QueryResultEffectReceiptRecordResponse, 'Data'> & { Data: EffectReceiptWire | undefined };

/** The command envelope of a recorded effect receipt, keeping which nullable receipt fields were present. */
export type EffectReceiptCommandResult = Omit<CommandResultRecordEffectReceiptResponse, 'Response'> & {
    Response: (Omit<RecordEffectReceiptResponse, 'Receipt'> & { Receipt: EffectReceiptWire | undefined }) | undefined;
};

/** The occurrences client, with effect receipt replies that keep the presence of nullable receipt fields. */
export type OccurrencesWithReceiptPresenceClient = Omit<OccurrencesClient, 'getEffectReceipt' | 'recordEffectReceipt'> & {
    getEffectReceipt(request: Parameters<OccurrencesClient['getEffectReceipt']>[0], options?: Parameters<OccurrencesClient['getEffectReceipt']>[1]): Promise<EffectReceiptQueryResult>;
    recordEffectReceipt(request: Parameters<OccurrencesClient['recordEffectReceipt']>[0], options?: Parameters<OccurrencesClient['recordEffectReceipt']>[1]): Promise<EffectReceiptCommandResult>;
};

const queryDataField = 6;
const commandResponseField = 7;
const recordResponseReceiptField = 2;

/** Decodes a looked-up effect receipt envelope, keeping which nullable receipt fields were present. */
export const EffectReceiptQueryResultMessage: { decode(input: Uint8Array): EffectReceiptQueryResult } = {
    ...QueryResultEffectReceiptRecordResponse,
    decode(input: Uint8Array): EffectReceiptQueryResult {
        const message = QueryResultEffectReceiptRecordResponse.decode(input);
        return { ...message, Data: withPresence(message.Data, nestedMessages([input], queryDataField)) };
    }
};

/** Decodes a recorded effect receipt envelope, keeping which nullable receipt fields were present. */
export const EffectReceiptCommandResultMessage: { decode(input: Uint8Array): EffectReceiptCommandResult } = {
    ...CommandResultRecordEffectReceiptResponse,
    decode(input: Uint8Array): EffectReceiptCommandResult {
        const message = CommandResultRecordEffectReceiptResponse.decode(input);
        if (message.Response === undefined) return { ...message, Response: undefined };
        const receipts = nestedMessages(nestedMessages([input], commandResponseField), recordResponseReceiptField);
        return { ...message, Response: { ...message.Response, Receipt: withPresence(message.Response.Receipt, receipts) } };
    }
};

/**
 * The occurrences service definition, with effect receipt replies that keep the presence of nullable receipt fields.
 * Typed as the generated definition so a client can be created from it; the client it creates is an
 * {@link OccurrencesWithReceiptPresenceClient}.
 */
export const OccurrencesWithReceiptPresenceDefinition = {
    ...OccurrencesDefinition,
    methods: {
        ...OccurrencesDefinition.methods,
        getEffectReceipt: { ...OccurrencesDefinition.methods.getEffectReceipt, responseType: EffectReceiptQueryResultMessage },
        recordEffectReceipt: { ...OccurrencesDefinition.methods.recordEffectReceipt, responseType: EffectReceiptCommandResultMessage }
    }
} as unknown as typeof OccurrencesDefinition;

function withPresence(receipt: EffectReceiptRecordResponse | undefined, encoded: Uint8Array[]): EffectReceiptWire | undefined {
    if (receipt === undefined) return undefined;
    const present = fieldsIn(encoded);
    const wire: EffectReceiptWire = { ...receipt };
    if (!present.has(5)) delete wire.EventSequenceId;
    if (!present.has(6)) delete wire.FirstSequenceNumber;
    if (!present.has(7)) delete wire.LastSequenceNumber;
    if (!present.has(9)) delete wire.Response;
    return wire;
}

// Protobuf merges repeated occurrences of an embedded message, so presence is the union over all of them.
function nestedMessages(messages: Uint8Array[], field: number): Uint8Array[] {
    const found: Uint8Array[] = [];
    for (const message of messages) {
        const reader = new BinaryReader(message);
        while (reader.pos < reader.len) {
            const [number, type] = reader.tag();
            if (number === field && type === WireType.LengthDelimited) found.push(reader.bytes());
            else reader.skip(type, number);
        }
    }
    return found;
}

function fieldsIn(messages: Uint8Array[]): Set<number> {
    const fields = new Set<number>();
    for (const message of messages) {
        const reader = new BinaryReader(message);
        while (reader.pos < reader.len) {
            const [number, type] = reader.tag();
            fields.add(number);
            reader.skip(type, number);
        }
    }
    return fields;
}
