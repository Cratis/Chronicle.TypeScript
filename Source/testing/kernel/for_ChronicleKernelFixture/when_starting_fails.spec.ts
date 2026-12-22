// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import { a_fixture_environment } from './given/a_fixture_environment.fixture.js';

describe('when starting fails', () => {
    it.each([false, true])('should time out opening the event store and release what it owns (launches kernel: %s)', async launchesKernel => {
        const given = a_fixture_environment();
        const endpoint = 'configured-kernel';
        const startupTimeoutMs = 50;
        given.getEventStore.mockImplementation(() => new Promise(() => {}));

        vi.useFakeTimers();
        try {
            let failure: unknown;
            void startChronicleKernelFixture({
                connectionString: launchesKernel ? undefined : endpoint,
                launcher: given.launcher,
                startupTimeoutMs
            }, given.dependencies).catch(error => { failure = error; });

            await vi.advanceTimersByTimeAsync(startupTimeoutMs - 1);
            expect(failure).toBeUndefined();
            await vi.advanceTimersByTimeAsync(1);

            expect(failure).toBeInstanceOf(Error);
            expect((failure as Error).message).not.toContain(endpoint);
            expect(given.client.dispose).toHaveBeenCalledOnce();
            expect(given.container.stop).toHaveBeenCalledTimes(launchesKernel ? 1 : 0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('should dispose the client, stop the started kernel and rethrow when the event store cannot be opened', async () => {
        const given = a_fixture_environment();
        const failure = new Error('kernel refused the connection');
        given.getEventStore.mockRejectedValueOnce(failure);

        await expect(startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies)).rejects.toBe(failure);

        expect(given.client.dispose).toHaveBeenCalledOnce();
        expect(given.container.stop).toHaveBeenCalledOnce();
    });

    it('should report both failures when the started kernel also cannot be stopped', async () => {
        const given = a_fixture_environment();
        const failure = new Error('kernel refused the connection');
        const stopFailure = new Error('container would not stop');
        given.getEventStore.mockRejectedValueOnce(failure);
        given.container.stop = async () => { throw stopFailure; };

        const error = await startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies).catch(caught => caught);

        expect(error).toBeInstanceOf(AggregateError);
        expect((error as AggregateError).errors).toEqual([failure, stopFailure]);
    });

    it('should stop the started kernel when reading its connection string throws', async () => {
        const given = a_fixture_environment();
        const failure = new Error('connection details unavailable');
        const launcher = async () => ({
            get connectionString(): string { throw failure; },
            stop: given.container.stop
        });

        await expect(startChronicleKernelFixture({ launcher }, given.dependencies)).rejects.toBe(failure);

        expect(given.container.stop).toHaveBeenCalledOnce();
        expect(given.createClient).not.toHaveBeenCalled();
    });

    it('should not create a client when the kernel cannot be started', async () => {
        const given = a_fixture_environment();
        const failure = new Error('image not found');
        given.launcher.mockRejectedValueOnce(failure);

        await expect(startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies)).rejects.toBe(failure);

        expect(given.createClient).not.toHaveBeenCalled();
    });
});
