// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import type { IChronicleClient } from '../../IChronicleClient.js';
import type { IEventStore } from '../../IEventStore.js';
import type { ChronicleKernelFixtureClientOptions, ChronicleKernelFixtureOptions } from './ChronicleKernelFixtureOptions.js';
import type { KernelContainer } from './KernelContainer.js';
import { testcontainersLauncher, type ModuleLoader } from './testcontainersLauncher.js';

/** The environment variable the integration specifications of this repository already use. */
export const DefaultConnectionStringEnvironmentVariable = 'CHRONICLE_INTEGRATION_CONNECTION_STRING';

/** The image started when no kernel is given, matching the Chronicle .NET integration fixture. */
export const DefaultKernelImage = 'cratis/chronicle:latest-development';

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
    private _stopped?: Promise<void>;

    /** @internal Use {@link ChronicleKernelFixture.start}. */
    constructor(
        /** The connection string the client uses. */
        readonly connectionString: string,
        /** The connected client. */
        readonly client: IChronicleClient,
        /** The event store the fixture opened. */
        readonly eventStore: IEventStore,
        private readonly _container?: KernelContainer) {
    }

    /** Whether the fixture started the kernel itself, and therefore stops it. */
    get ownsKernel(): boolean {
        return this._container !== undefined;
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
        this._stopped ??= release(this.client, this._container);
        return this._stopped;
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

/** @internal Starts a fixture with explicit dependencies; {@link ChronicleKernelFixture.start} supplies the real ones. */
export async function startChronicleKernelFixture(
    options: ChronicleKernelFixtureOptions,
    dependencies: ChronicleKernelFixtureDependencies): Promise<ChronicleKernelFixture> {
    const environmentVariable = options.connectionStringEnvironmentVariable ?? DefaultConnectionStringEnvironmentVariable;
    const configured = options.connectionString || dependencies.environment[environmentVariable] || undefined;

    let container: KernelContainer | undefined;
    if (!configured) {
        const launch = options.launcher ?? testcontainersLauncher(environmentVariable, dependencies.loadModule);
        container = await launch({
            image: options.image ?? DefaultKernelImage,
            startupTimeoutMs: options.startupTimeoutMs ?? defaultStartupTimeoutMs
        });
    }
    const connectionString = configured ?? container!.connectionString;

    let client: IChronicleClient | undefined;
    try {
        client = dependencies.createClient(connectionString, options.client);
        const storeName = options.eventStore ?? `IntegrationSpecs${randomUUID().replaceAll('-', '').slice(0, 12)}`;
        const eventStore = await client.getEventStore(storeName, options.namespace);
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
