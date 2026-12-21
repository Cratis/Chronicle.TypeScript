// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** What a container launcher is asked to start. */
export interface KernelContainerRequest {
    /** The Chronicle kernel image, for example `cratis/chronicle:latest-development`. */
    readonly image: string;

    /** How long to wait for the kernel to report healthy before giving up. */
    readonly startupTimeoutMs: number;
}

/** A started Chronicle kernel that the fixture owns and stops. */
export interface KernelContainer {
    /** A Chronicle connection string that reaches the started kernel. */
    readonly connectionString: string;

    /** Stops the kernel and removes what it created. */
    stop(): Promise<void>;
}

/** Starts a Chronicle kernel and resolves once it accepts connections. */
export type KernelContainerLauncher = (request: KernelContainerRequest) => Promise<KernelContainer>;
