// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import type { IChronicleClient } from '../../IChronicleClient.js';
import type { IEventStore } from '../../IEventStore.js';
import { ChronicleConnectionString } from '../../connection/ChronicleConnectionString.js';
import type { ChronicleKernelFixtureClientOptions, ChronicleKernelFixtureOptions } from './ChronicleKernelFixtureOptions.js';
import type { KernelContainer } from './KernelContainer.js';
import { testcontainersLauncher, type ModuleLoader } from './testcontainersLauncher.js';

/** The environment variable the integration specifications of this repository already use. */
export const DefaultConnectionStringEnvironmentVariable = 'CHRONICLE_INTEGRATION_CONNECTION_STRING';

/** The image started when no kernel is given, matching the primary Chronicle integration CI service. */
export const DefaultKernelImage = 'cratis/chronicle:19.274.2-development';

const defaultStartupTimeoutMs = 120_000;

/** What {@link startChronicleKernelFixture} reaches outside the process; replaced in specifications. */
export interface ChronicleKernelFixtureDependencies {
    readonly environment: Readonly<Record<string, string | undefined>>;
    readonly createClient: (connectionString: string, options?: ChronicleKernelFixtureClientOptions) => IChronicleClient;
    readonly loadModule?: ModuleLoader;
}

const defaultDependencies: ChronicleKernelFixtureDependencies = {
    environment: process.env,
    createClient: (connectionString, options) => new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, options))
};

/**
 * Gives an integration specification a connected client and event store on a real Chronicle kernel.
 * It uses an already-running kernel when one is configured and otherwise starts one, which it stops again in {@link stop}.
 *
 * @example
 * let fixture: ChronicleKernelFixture;
 * beforeAll(async () => { fixture = await ChronicleKernelFixture.start({ client: { clientArtifactsProvider } }); });
 * afterAll(() => fixture?.stop());
 */
export class ChronicleKernelFixture {
    readonly #connectionString: string;
    readonly #client: IChronicleClient;
    readonly #eventStore: IEventStore;
    readonly #container?: KernelContainer;
    #stopped?: Promise<void>;

    /** @internal Use {@link ChronicleKernelFixture.start}. */
    constructor(connectionString: string, client: IChronicleClient, eventStore: IEventStore, container?: KernelContainer) {
        this.#connectionString = connectionString;
        this.#client = client;
        this.#eventStore = eventStore;
        this.#container = container;
    }

    /** The redacted connection string for diagnostics, not for opening a connection. */
    get connectionString(): string {
        return ChronicleConnectionString.redact(this.#connectionString);
    }

    /** The connected client. */
    get client(): IChronicleClient {
        return this.#client;
    }

    /** The event store the fixture opened. */
    get eventStore(): IEventStore {
        return this.#eventStore;
    }

    /** Whether the fixture started the kernel itself, and therefore stops it. */
    get ownsKernel(): boolean {
        return this.#container !== undefined;
    }

    /** Returns only safe diagnostics, without traversing the client, store or container. */
    toJSON() {
        return { connectionString: this.connectionString, ownsKernel: this.ownsKernel };
    }

    [inspect.custom]() {
        return this.toJSON();
    }

    /**
     * Connects to a configured kernel, or starts one, and opens an event store on it.
     * Precedence: `options.connectionString`, then the connection string environment variable, then a started kernel.
     * @param options Options for the fixture.
     */
    static start(options: ChronicleKernelFixtureOptions = {}): Promise<ChronicleKernelFixture> {
        return startChronicleKernelFixture(options, defaultDependencies);
    }

    /** Disposes the client and stops the kernel if the fixture started it. Calling it again has no further effect. */
    stop(): Promise<void> {
        // Publish the promise before invoking client code that can call stop() again.
        this.#stopped ??= Promise.resolve().then(() => release(this.#client, this.#container));
        return this.#stopped;
    }
}

// Runs every step even when an earlier one fails, so a failing client dispose never leaks a started container.
async function release(client: IChronicleClient | undefined, container: KernelContainer | undefined): Promise<void> {
    const outcomes = [
        await settle(async () => client?.dispose()),
        await settle(async () => container?.stop())
    ];
    const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected').map(outcome => outcome.reason);
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Failed to release the Chronicle kernel fixture');
}

async function settle(step: () => Promise<unknown>): Promise<PromiseSettledResult<unknown>> {
    const [outcome] = await Promise.allSettled([step()]);
    return outcome;
}

async function openEventStoreWithin(startup: Promise<IEventStore>, timeoutMs: number): Promise<IEventStore> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out opening the Chronicle kernel fixture event store after ${timeoutMs} ms`)), timeoutMs);
    });
    try {
        return await Promise.race([startup, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/** @internal Starts a fixture with explicit dependencies; {@link ChronicleKernelFixture.start} supplies the real ones. */
export async function startChronicleKernelFixture(
    options: ChronicleKernelFixtureOptions,
    dependencies: ChronicleKernelFixtureDependencies): Promise<ChronicleKernelFixture> {
    const environmentVariable = options.connectionStringEnvironmentVariable ?? DefaultConnectionStringEnvironmentVariable;
    const configured = options.connectionString || dependencies.environment[environmentVariable] || undefined;
    const startupTimeoutMs = options.startupTimeoutMs ?? defaultStartupTimeoutMs;

    let container: KernelContainer | undefined;
    if (!configured) {
        const launch = options.launcher ?? testcontainersLauncher(environmentVariable, dependencies.loadModule);
        container = await launch({
            image: options.image ?? DefaultKernelImage,
            startupTimeoutMs
        });
    }

    let client: IChronicleClient | undefined;
    try {
        const connectionString = configured ?? container!.connectionString;
        client = dependencies.createClient(connectionString, options.client);
        const storeName = options.eventStore ?? `IntegrationSpecs${randomUUID().replaceAll('-', '').slice(0, 12)}`;
        const eventStore = await openEventStoreWithin(client.getEventStore(storeName, options.namespace), startupTimeoutMs);
        return new ChronicleKernelFixture(connectionString, client, eventStore, container);
    } catch (error) {
        try {
            await release(client, container);
        } catch (cleanupError) {
            throw new AggregateError([error, cleanupError], 'Failed to start the Chronicle kernel fixture, and failed to release what it had started');
        }
        throw error;
    }
}
