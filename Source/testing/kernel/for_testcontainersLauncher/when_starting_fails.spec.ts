// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { testcontainersLauncher } from '../testcontainersLauncher.js';

const containerId = 'kernel-container';
const startupFailure = new Error('kernel startup failed');

function failingLauncher(created: boolean, remove: () => Promise<void>, legacyExport: boolean) {
    const getById = vi.fn(() => ({ remove }));
    const getContainerRuntimeClient = async () => ({ container: { getById } });
    const load = async (name: string) => name === 'testcontainers' ? {
        GenericContainer: class {
            protected hostConfig = {};
            declare protected containerCreated?: (id: string) => Promise<void>;

            withExposedPorts() { return this; }
            withExtraHosts() { return this; }
            withWaitStrategy() { return this; }
            withStartupTimeout() { return this; }

            async start() {
                if (created) await this.containerCreated?.(containerId);
                throw startupFailure;
            }
        },
        Wait: { forHttp: () => ({ usingTls: () => ({ allowInsecure: () => ({}) }) }) },
        ...(legacyExport ? {} : { getContainerRuntimeClient })
    } : { getContainerRuntimeClient };

    const launch = testcontainersLauncher('KERNEL', load);
    return { result: launch({ image: 'development-kernel', startupTimeoutMs: 1000 }), getById };
}

describe('when starting a testcontainers kernel fails', () => {
    it.each([false, true])('should remove the created kernel and preserve the startup error (legacy export: %s)', async legacyExport => {
        const remove = vi.fn().mockResolvedValue(undefined);
        const { result, getById } = failingLauncher(true, remove, legacyExport);

        await expect(result).rejects.toBe(startupFailure);

        expect(getById).toHaveBeenCalledExactlyOnceWith(containerId);
        expect(remove).toHaveBeenCalledExactlyOnceWith({ force: true, v: true });
    });

    it('should propagate the startup failure when testcontainers already removed the kernel', async () => {
        const remove = vi.fn().mockRejectedValue({ statusCode: 404 });
        const { result } = failingLauncher(true, remove, false);

        await expect(result).rejects.toBe(startupFailure);

        expect(remove).toHaveBeenCalledOnce();
    });

    it('should not attempt to remove a kernel before it is created', async () => {
        const remove = vi.fn();
        const { result, getById } = failingLauncher(false, remove, false);

        await expect(result).rejects.toBe(startupFailure);

        expect(getById).not.toHaveBeenCalled();
    });
});
