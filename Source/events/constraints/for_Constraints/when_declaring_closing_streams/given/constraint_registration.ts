// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { vi } from 'vitest';
import type { Constructor } from '@cratis/fundamentals';
import type { RegisterConstraintsRequest } from '@cratis/chronicle.contracts';
import type { ChronicleConnection } from '../../../../../connection/index.js';
import { Constraints } from '../../../index.js';

export function constraintRegistration(eventTypes: Constructor[], kernel: { version?: string; advertisesCapability: boolean } = { version: '19.258.0', advertisesCapability: true }) {
    const register = vi.fn<(request: RegisterConstraintsRequest) => Promise<object>>().mockResolvedValue({});
    const connection = {
        constraints: { register },
        getKernelVersion: async () => kernel.version,
        hasKernelCapability: async (capability: string) => capability === 'closes-stream-constraints' && kernel.advertisesCapability
    } as unknown as ChronicleConnection;
    const constraints = new Constraints('store', connection, {
        eventTypes, readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
        projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    });
    return { constraints, register };
}
