// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { KernelPort, testcontainersLauncher } from '../testcontainersLauncher.js';

describe('when publishing the kernel port', () => {
    it.each([`${KernelPort}`, `${KernelPort}/tcp`])('should publish a random loopback port for the %s binding', async defaultPortKey => {
        const start = vi.fn();
        const load = async () => ({
            GenericContainer: class {
                protected hostConfig = {};

                withExposedPorts() {
                    this.hostConfig = { PortBindings: { [defaultPortKey]: [{ HostPort: '0' }] } };
                    return this;
                }

                withExtraHosts() { return this; }
                withWaitStrategy() { return this; }
                withStartupTimeout() { return this; }

                async start() {
                    start(this.hostConfig);
                    return { getHost: () => '127.0.0.1', getMappedPort: () => 46000 };
                }
            },
            Wait: { forHttp: () => ({ usingTls: () => ({ allowInsecure: () => ({}) }) }) }
        });

        await testcontainersLauncher('KERNEL', load)({ image: 'development-kernel', startupTimeoutMs: 1000 });

        expect(start).toHaveBeenCalledExactlyOnceWith({
            PortBindings: { [`${KernelPort}/tcp`]: [{ HostIp: '127.0.0.1', HostPort: '0' }] }
        });
    });
});
