// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ChronicleOptions } from '../../ChronicleOptions.js';
import type { KernelContainerLauncher } from './KernelContainer.js';

/** Client options passed to {@link ChronicleOptions.fromConnectionString} for the fixture's client. */
export type ChronicleKernelFixtureClientOptions = NonNullable<Parameters<typeof ChronicleOptions.fromConnectionString>[1]>;

/** Options for {@link ChronicleKernelFixture.start}. */
export interface ChronicleKernelFixtureOptions {
    /** Connects to this already-running kernel; takes precedence over the environment variable and over starting a container. */
    readonly connectionString?: string;

    /** The environment variable holding an already-running kernel's connection string. Defaults to `CHRONICLE_INTEGRATION_CONNECTION_STRING`. */
    readonly connectionStringEnvironmentVariable?: string;

    /** The kernel image started when no connection string is given. Defaults to {@link DefaultKernelImage}. */
    readonly image?: string;

    /** Timeout for opening the event store, and a separate timeout for a started kernel's health check. Defaults to 120 seconds per phase. */
    readonly startupTimeoutMs?: number;

    /** Starts the kernel when no connection string is given. Defaults to a launcher using the optional `testcontainers` package. */
    readonly launcher?: KernelContainerLauncher;

    /** The event store the fixture opens. Defaults to a unique name, so parallel spec files do not share state. */
    readonly eventStore?: string;

    /** The namespace the fixture opens the event store in. Defaults to the client's namespace resolution. */
    readonly namespace?: string;

    /** Options for the fixture's client, such as the artifacts it registers. */
    readonly client?: ChronicleKernelFixtureClientOptions;
}
