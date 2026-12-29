// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { CaptureStatus as WireStatus } from '@cratis/chronicle.contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../connection/index.js';
import { ChronicleCallFailed } from '../connection/callResults.js';
import { fromContractsGuid } from '../connection/Guid.js';
import { Captures } from './Captures.js';
import { capture, getCaptureMetadata } from './capture.js';

const captureId = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const declaration = 'capture ExchangeRates\n    from api "https://example.com/rates"';
const authorized = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], AuthorizationFailureReason: '' };

function details(status: WireStatus, text = declaration) {
    return { Id: captureId, Name: 'ExchangeRates', Declaration: text, Status: status };
}

function createCaptures(held: ReturnType<typeof details>[] = []) {
    const client = {
        getCaptures: vi.fn().mockResolvedValue({ ...authorized, Data: held }),
        observeCaptures: vi.fn(),
        saveCapture: vi.fn().mockResolvedValue({ ...authorized, Response: { Capture: details(WireStatus.Stopped), Messages: [] } }),
        startCapture: vi.fn().mockResolvedValue({ ...authorized, Response: { Messages: [] } }),
        stopCapture: vi.fn().mockResolvedValue(authorized),
        deleteCapture: vi.fn().mockResolvedValue(authorized),
        validateCaptureDeclaration: vi.fn().mockResolvedValue({ ...authorized, Response: { Messages: [] } }),
        capturedEvents: vi.fn().mockResolvedValue({ ...authorized, Data: [] })
    };
    const connection = { captures: client, logger: undefined } as unknown as ChronicleConnection;
    return { captures: new Captures('my-store', 'Default', connection), client };
}

describe('Captures', () => {
    it('lists what the store holds', async () => {
        const { captures } = createCaptures([details(WireStatus.Started)]);

        const all = await captures.getAll();

        expect(all).toEqual([{ id: captureId, name: 'ExchangeRates', declaration, status: 'started', isStarted: true }]);
    });

    it('addresses a capture by the wire form of its id', async () => {
        const { captures, client } = createCaptures();

        await captures.stop(captureId);

        const sent = client.stopCapture.mock.calls[0][0];
        expect(sent.EventStore).toBe('my-store');
        expect(fromContractsGuid(sent.CaptureId).toString()).toBe(captureId);
    });

    it('refuses an id that is not a GUID', async () => {
        const { captures } = createCaptures();

        await expect(captures.stop('exchange-rates')).rejects.toThrow('must be a GUID');
    });

    it('reports a rejected declaration as messages rather than throwing', async () => {
        const { captures, client } = createCaptures();
        client.saveCapture.mockResolvedValue({
            ...authorized,
            Response: { Capture: undefined, Messages: [{ Message: "unknown source kind 'apo'", Line: 2, Column: 10 }] }
        });

        const result = await captures.save(captureId, declaration);

        expect(result).toEqual({ isSuccess: false, messages: [{ message: "unknown source kind 'apo'", line: 2, column: 10 }] });
    });

    it('throws when the kernel refuses the call', async () => {
        const { captures, client } = createCaptures();
        client.stopCapture.mockResolvedValue({ ...authorized, ExceptionMessages: ['no such capture'] });

        await expect(captures.stop(captureId)).rejects.toBeInstanceOf(ChronicleCallFailed);
    });

    it('carries the captured events with their context', async () => {
        const { captures, client } = createCaptures();
        client.capturedEvents.mockResolvedValue({
            ...authorized,
            Data: [{
                Id: '42', Content: '{"rate":1.5}',
                Context: { EventType: { Id: 'rate-observed' }, EventSourceId: 'usd', SequenceNumber: 42n, Occurred: { Value: '2025-01-01T00:00:00+00:00' } }
            }]
        });

        const events = await captures.capturedEvents('ExchangeRates', 10);

        expect(client.capturedEvents).toHaveBeenCalledWith({ EventStore: 'my-store', CaptureName: 'ExchangeRates', Namespace: 'Default', MaxEvents: 10 });
        expect(events).toEqual([{
            id: '42', content: '{"rate":1.5}', eventTypeId: 'rate-observed', eventSourceId: 'usd', sequenceNumber: 42n, occurred: '2025-01-01T00:00:00+00:00'
        }]);
    });

    describe('registering', () => {
        it('saves and starts a capture the kernel does not hold', async () => {
            const { captures, client } = createCaptures();

            const result = await captures.register(captureId, declaration);

            expect(result.isSuccess).toBe(true);
            expect(client.saveCapture).toHaveBeenCalledTimes(1);
            expect(client.startCapture).toHaveBeenCalledTimes(1);
        });

        it('leaves a running capture with the same declaration alone', async () => {
            const { captures, client } = createCaptures([details(WireStatus.Started)]);

            const result = await captures.register(captureId, declaration);

            expect(result.isSuccess).toBe(true);
            expect(client.saveCapture).not.toHaveBeenCalled();
            expect(client.stopCapture).not.toHaveBeenCalled();
            expect(client.startCapture).not.toHaveBeenCalled();
        });

        it('starts a stopped capture with the same declaration when it should run', async () => {
            const { captures, client } = createCaptures([details(WireStatus.Stopped)]);

            await captures.register(captureId, declaration);

            expect(client.saveCapture).not.toHaveBeenCalled();
            expect(client.startCapture).toHaveBeenCalledTimes(1);
        });

        it('keeps a stopped capture stopped when it should not run', async () => {
            const { captures, client } = createCaptures([details(WireStatus.Stopped)]);

            await captures.register(captureId, declaration, { start: false });

            expect(client.startCapture).not.toHaveBeenCalled();
        });

        it('stops a running capture whose declaration changed before saving it', async () => {
            const { captures, client } = createCaptures([details(WireStatus.Started, 'capture ExchangeRates\n    from api "https://old.example.com"')]);

            await captures.register(captureId, declaration);

            const order = [client.stopCapture, client.saveCapture, client.startCapture].map(mock => mock.mock.invocationCallOrder[0]);
            expect(order).toEqual([...order].sort((a, b) => a - b));
            expect(order.every(value => value !== undefined)).toBe(true);
        });

        it('does not start a capture the kernel rejected', async () => {
            const { captures, client } = createCaptures();
            client.saveCapture.mockResolvedValue({ ...authorized, Response: { Capture: undefined, Messages: [{ Message: 'nope', Line: 1, Column: 2 }] } });

            const result = await captures.register(captureId, declaration);

            expect(result.isSuccess).toBe(false);
            expect(client.startCapture).not.toHaveBeenCalled();
        });
    });

    describe('declared with the decorator', () => {
        it('is registered on discovery', async () => {
            @capture(captureId, declaration)
            class ExchangeRates {}

            const client = createCaptures().client;
            const connection = { captures: client, logger: undefined } as unknown as ChronicleConnection;
            const captures = new Captures('my-store', 'Default', connection, { captures: [ExchangeRates] } as never);

            await captures.registerDiscovered();

            expect(getCaptureMetadata(ExchangeRates)).toEqual({ id: captureId, declaration, start: true });
            expect(client.saveCapture).toHaveBeenCalledTimes(1);
            expect(client.startCapture).toHaveBeenCalledTimes(1);
        });
    });
});
