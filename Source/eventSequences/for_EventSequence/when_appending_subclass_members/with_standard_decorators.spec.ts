// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventSequencesDefinition } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import { ChronicleLogLevel } from '../../../logging/ChronicleLogLevel.js';
import { Address, a_sequence, an_event_type, ExtendedAddress, RegisteredAddress } from './given.fixture.js';

describe('when appending an event with subclass members', () => {
    it.each([
        ['undeclared', 'alternate', new ExtendedAddress(), { subclass: 'ExtendedAddress', memberCount: 2 }],
        ['listed in derivatives', 'address', new ExtendedAddress(), { subclass: 'ExtendedAddress', memberCount: 2 }],
        ['registered with derivedType', 'address', new RegisteredAddress(), { subclass: 'RegisteredAddress', memberCount: 1 }]
    ] as const)('should warn for a subclass %s', async (variant, path, address, reported) => {
        const { sequence, log } = a_sequence();
        const id = `subclass-${variant}`;
        const Event = an_event_type(id);
        await sequence.append('order', Object.assign(new Event(), { [path]: address }));
        expect(log.mock.calls).toEqual([[expect.objectContaining({
            level: ChronicleLogLevel.Warn, attributes: expect.objectContaining({ eventTypeId: id, path, ...reported })
        })]]);
        expect(JSON.stringify(log.mock.calls)).not.toContain('test-person@example.invalid');
    });

    it.each([
        ['the declared class', Object.assign(new Address(), { extra: true })],
        ['a plain object', { city: 'Example', extra: true }]
    ] as const)('should be silent for %s', async (variant, address) => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type(`subclass-not-${variant}`);
        await sequence.append('order', Object.assign(new Event(), { address }));
        expect(log).not.toHaveBeenCalled();
    });

    it('should not log keys that are only known at runtime', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-runtime-keys');
        const address = Object.assign(new RegisteredAddress(), { 'test-person@example.invalid': true });
        await sequence.append('order', Object.assign(new Event(), { address }));
        expect(log).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(log.mock.calls)).not.toContain('test-person@example.invalid');
    });

    it('should be silent for a subclass member without a value', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-undefined-member');
        const address = Object.assign(new RegisteredAddress(), { region: undefined });
        await sequence.append('order', Object.assign(new Event(), { address }));
        expect(log).not.toHaveBeenCalled();
    });

    it('should warn once per path, including two paths to the same instance', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-two-paths');
        const address = new ExtendedAddress();
        await sequence.append('order', Object.assign(new Event(), { address, alternate: address }));
        await sequence.append('order', Object.assign(new Event(), { address: new RegisteredAddress() }));
        expect(log.mock.calls.map(([entry]) => entry.attributes.path).sort()).toEqual(['address', 'alternate']);
    });

    it('should use declared names for nested values and [] for array items', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-nested-and-array');
        const event = new Event();
        event.delivery.destination = new RegisteredAddress();
        event.stops = [new RegisteredAddress(), new ExtendedAddress()];
        await sequence.append('order', event);
        expect(log.mock.calls.map(([entry]) => entry.attributes.path).sort()).toEqual(['delivery.destination', 'stops[]']);
    });

    it('should leave request bytes and the result unchanged when it warns', async () => {
        const { sequence, log, append } = a_sequence();
        const Event = an_event_type('subclass-unchanged-bytes');
        const event = Object.assign(new Event(), { address: new RegisteredAddress() });
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            const options = { correlationId: 'b10cf69b-a738-45b8-a648-ed0541f00f4a' };
            const first = await sequence.append('order', event, options);
            const second = await sequence.append('order', event, options);
            const { requestType } = EventSequencesDefinition.methods.append;
            const requests = append.mock.calls.map(([request]) => requestType.encode(requestType.fromPartial(request)).finish());
            expect(requests[0]).toEqual(requests[1]);
            expect(first).toMatchObject({ ...second, waitForCompletion: expect.any(Function) });
            expect(log).toHaveBeenCalledTimes(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('should neither call a getter a second time nor report it as a data property', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-getter');
        const address = new RegisteredAddress();
        let reads = 0;
        Object.defineProperty(address, 'computed', {
            get() {
                if (++reads > 1) throw new Error('Getter read more than once');
                return 'computed';
            }
        });
        await sequence.append('order', Object.assign(new Event(), { address }));
        expect(reads).toBe(1);
        expect(log.mock.calls.map(([entry]) => entry.attributes.memberCount)).toEqual([1]);
    });

    it('should still send the event when a proxy rejects diagnostic inspection', async () => {
        const { sequence, append } = a_sequence();
        const Event = an_event_type('subclass-proxy');
        const address = new Proxy(new RegisteredAddress(), {
            getOwnPropertyDescriptor() { throw new Error('Descriptor unavailable'); }
        });
        const result = await sequence.append('order', Object.assign(new Event(), { address }));
        expect(result.isSuccess && append.mock.calls.length === 1).toBe(true);
    });

    it('should leave a serialization failure for cyclic values unchanged', async () => {
        const { sequence, append } = a_sequence();
        const Event = an_event_type('subclass-cycle');
        const address = Object.assign(new RegisteredAddress(), { cycle: new Array<object>() });
        address.cycle.push(address);
        await expect(sequence.append('order', Object.assign(new Event(), { address }))).rejects.toThrow(RangeError);
        expect(append).not.toHaveBeenCalled();
    });

    it('should compare shared array items once, not once per reference', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-shared-items');
        const address = new RegisteredAddress();
        const propertyNames = vi.spyOn(Object, 'getOwnPropertyNames');
        try {
            await sequence.append('order', Object.assign(new Event(), { stops: Array<Address>(1000).fill(address) }));
            expect(log).toHaveBeenCalledTimes(1);
            // The existing serializer enumerates each item. The diagnostic can do so at most once more.
            expect(propertyNames.mock.calls.filter(([value]) => value === address).length).toBeLessThanOrEqual(1001);
        } finally {
            propertyNames.mockRestore();
        }
    });
});
