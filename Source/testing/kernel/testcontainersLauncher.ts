// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { KernelContainer, KernelContainerLauncher, KernelContainerRequest } from './KernelContainer.js';
import { TestcontainersNotInstalled } from './TestcontainersNotInstalled.js';

/** The kernel port inside the development image. */
export const KernelPort = 35000;

/** The well-known client credentials of the Chronicle development image. */
export const DevelopmentClientCredentials = 'chronicle-dev-client:chronicle-dev-secret';

/** Loads a module by name; injected so the missing-package path can be exercised without uninstalling anything. */
export type ModuleLoader = (name: string) => Promise<unknown>;

// The name is held in a variable so neither TypeScript nor bundlers resolve the optional package at build time.
const testcontainersModule = 'testcontainers';
const loadModule: ModuleLoader = name => import(name);

interface StartedContainer {
    getHost(): string;
    getMappedPort(port: number): number;
    stop(): Promise<unknown>;
}

// The subset of the testcontainers API the launcher uses; the package itself is an optional peer.
declare class ContainerBuilder {
    protected hostConfig: { PortBindings?: Record<string, { HostIp: string; HostPort: string }[]> };
    constructor(image: string);
    withExposedPorts(...ports: number[]): ContainerBuilder;
    withExtraHosts(hosts: { host: string; ipAddress: string }[]): ContainerBuilder;
    withWaitStrategy(strategy: unknown): ContainerBuilder;
    withStartupTimeout(ms: number): ContainerBuilder;
    protected containerCreated?(id: string): Promise<void>;
    start(): Promise<StartedContainer>;
}

interface Testcontainers {
    GenericContainer: typeof ContainerBuilder;
    Wait: { forHttp(path: string, port: number): { usingTls(): { allowInsecure(): unknown } } };
    getContainerRuntimeClient?(): Promise<{
        container: { getById(id: string): { remove(options: { force: boolean; v: boolean }): Promise<unknown> } };
    }>;
}

async function removeFailedContainer(id: string, testcontainers: Testcontainers, load: ModuleLoader): Promise<void> {
    // Early Testcontainers 10 releases only export the runtime client from this submodule.
    const runtime = testcontainers.getContainerRuntimeClient ?? (
        await load('testcontainers/build/container-runtime/index.js') as Required<Pick<Testcontainers, 'getContainerRuntimeClient'>>
    ).getContainerRuntimeClient;
    const { container } = await runtime();
    try {
        await container.getById(id).remove({ force: true, v: true });
    } catch (error) {
        // Testcontainers already tries to remove the container when its health wait fails.
        if ((error as { statusCode?: unknown } | undefined)?.statusCode !== 404) throw error;
    }
}

function isMissingModule(error: unknown): boolean {
    const code = (error as { code?: unknown } | undefined)?.code;
    return code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
}

/**
 * Creates a launcher that starts the Chronicle development image through the optional `testcontainers` package.
 * The package is loaded only when a kernel is started, so importing the fixture never requires Docker.
 * @param environmentVariable The variable named in the error when the package is missing.
 * @param load Loads the package; replaceable for specifications.
 */
export function testcontainersLauncher(environmentVariable: string, load: ModuleLoader = loadModule): KernelContainerLauncher {
    return async (request: KernelContainerRequest): Promise<KernelContainer> => {
        let testcontainers: Testcontainers;
        try {
            testcontainers = await load(testcontainersModule) as Testcontainers;
        } catch (error) {
            if (isMissingModule(error)) throw new TestcontainersNotInstalled(environmentVariable, error);
            throw error;
        }

        const { GenericContainer, Wait } = testcontainers;
        class LoopbackKernelContainer extends GenericContainer {
            #containerId?: string;

            constructor(image: string) {
                super(image);
                this.withExposedPorts(KernelPort);
                // Testcontainers 10 and 11 track exposed ports for waits and lookups, but only
                // allow setting the host port there. Replace the wildcard binding via protected HostConfig.
                this.hostConfig.PortBindings = {
                    [`${KernelPort}/tcp`]: [{ HostIp: '127.0.0.1', HostPort: '0' }]
                };
            }

            protected override async containerCreated(id: string): Promise<void> {
                this.#containerId = id;
            }

            override async start(): Promise<StartedContainer> {
                try {
                    return await super.start();
                } catch (error) {
                    if (this.#containerId) {
                        try {
                            await removeFailedContainer(this.#containerId, testcontainers, load);
                        } catch {
                            throw new Error('Failed to start and remove the Chronicle kernel container', { cause: error });
                        }
                    }
                    throw error;
                }
            }
        }

        const started = await new LoopbackKernelContainer(request.image)
            // Lets the kernel reach webhook receivers in the test process, as Docker Desktop does by default.
            .withExtraHosts([{ host: 'host.docker.internal', ipAddress: 'host-gateway' }])
            .withWaitStrategy(Wait.forHttp('/health', KernelPort).usingTls().allowInsecure())
            .withStartupTimeout(request.startupTimeoutMs)
            .start();

        return {
            connectionString: `chronicle://${DevelopmentClientCredentials}@${started.getHost()}:${started.getMappedPort(KernelPort)}`,
            stop: async () => { await started.stop(); }
        };
    };
}
