// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BinaryWriter } from '@bufbuild/protobuf/wire';
import { chai, describe, it } from 'vitest';
import { EffectReceiptCommandResultMessage, EffectReceiptQueryResultMessage, type EffectReceiptWire } from '../contracts.js';

const should = chai.should();

// The kernel writes a nullable field whenever it has a value, including a zero position or an empty string.
function receipt(withAppendedEvents: boolean): Uint8Array {
    const writer = new BinaryWriter().uint32(10).string('effect:1').uint32(18).string('occurrence-1');
    if (withAppendedEvents) writer.uint32(42).string('event-log').uint32(48).uint64(0n).uint32(56).uint64(0n).uint32(74).string('');
    return writer.finish();
}

const query = (withAppendedEvents: boolean) =>
    EffectReceiptQueryResultMessage.decode(new BinaryWriter().uint32(16).bool(true).uint32(50).bytes(receipt(withAppendedEvents)).finish()).Data!;

const command = (withAppendedEvents: boolean) =>
    EffectReceiptCommandResultMessage.decode(new BinaryWriter().uint32(16).bool(true).uint32(58)
        .bytes(new BinaryWriter().uint32(8).int32(1).uint32(18).bytes(receipt(withAppendedEvents)).finish()).finish()).Response!.Receipt!;

describe.each([
    ['a looked-up receipt', query],
    ['a recorded receipt', command]
])('when decoding %s', (_, decode: (withAppendedEvents: boolean) => EffectReceiptWire) => {
    it('should keep a zero position the kernel sent', () => {
        const decoded = decode(true);
        decoded.EventSequenceId!.should.equal('event-log');
        decoded.FirstSequenceNumber!.should.equal(0n);
        decoded.LastSequenceNumber!.should.equal(0n);
        decoded.Response!.should.equal('');
    });

    it('should leave out what the kernel did not send', () => {
        const decoded = decode(false);
        should.not.exist(decoded.EventSequenceId);
        should.not.exist(decoded.FirstSequenceNumber);
        should.not.exist(decoded.LastSequenceNumber);
        should.not.exist(decoded.Response);
    });
});
