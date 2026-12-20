// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { vi } from 'vitest';
import type { IChronicleClient } from '../../../../IChronicleClient.js';
import type { IEventStore } from '../../../../IEventStore.js';
import type { ChronicleKernelFixtureDependencies } from '../../ChronicleKernelFixture.js';
import type { KernelContainer, KernelContainerRequest } from '../../KernelContainer.js';

export const startedConnectionString = 'chronicle://started-kernel:35000';

/** Records what the fixture does with the client, the container and the launcher, in order. */
export function a_fixture_environment(environment: Record<string, string | undefined> = {}) {
    const steps: string[] = [];
    const eventStore = {} as IEventStore;
    const getEventStore = vi.fn(async (name: string) => { steps.push(`open ${name}`); return eventStore; });
    const client = { getEventStore, dispose: vi.fn(() => { steps.push('dispose client'); }) } as unknown as IChronicleClient;
    const createClient = vi.fn((connectionString: string) => { steps.push(`connect ${connectionString}`); return client; });
    const container: KernelContainer = {
        connectionString: startedConnectionString,
        stop: vi.fn(async () => { steps.push('stop kernel'); })
    };
    const launcher = vi.fn(async (request: KernelContainerRequest) => { steps.push(`start ${request.image}`); return container; });
    const dependencies: ChronicleKernelFixtureDependencies = { environment, createClient };
    return { steps, eventStore, getEventStore, client, createClient, container, launcher, dependencies };
}
