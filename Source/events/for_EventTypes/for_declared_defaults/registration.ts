// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { RegisterEventTypesRequest } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import { vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { EventTypes } from '../../EventTypes.js';

export function registrationFor(...eventTypes: Constructor[]) {
    const register = vi.fn<(request: RegisterEventTypesRequest) => Promise<object>>().mockResolvedValue({});
    const connection = { eventTypes: { registerEventTypes: register } } as unknown as ChronicleConnection;
    const artifacts: IClientArtifactsProvider = {
        eventTypes, readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
        projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
    const events = new EventTypes('orders', connection, artifacts);
    return { register, async send() {
        await events.register();
        return register.mock.calls[0][0].Types[0];
    } };
}
