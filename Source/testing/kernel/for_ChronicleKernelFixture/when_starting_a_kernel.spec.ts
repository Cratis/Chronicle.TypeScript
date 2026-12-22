// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import { a_fixture_environment, startedConnectionString } from './given/a_fixture_environment.fixture.js';

describe('when starting a kernel', () => {
    it('should start the default image, open the named store and stop the kernel once after disposing the client', async () => {
        const given = a_fixture_environment();
        const clientOptions = { discoveryPatterns: [] };
        const fixture = await startChronicleKernelFixture(
            { launcher: given.launcher, eventStore: 'Orders', namespace: 'tenant', client: clientOptions },
            given.dependencies);

        await fixture.stop();
        await fixture.stop();

        const image = 'cratis/chronicle:19.251.0-development';
        expect(given.launcher).toHaveBeenCalledWith({ image, startupTimeoutMs: 120_000 });
        expect(given.createClient).toHaveBeenCalledWith(startedConnectionString, clientOptions);
        expect(given.getEventStore).toHaveBeenCalledWith('Orders', 'tenant');
        expect(fixture.eventStore).toBe(given.eventStore);
        expect(given.steps).toEqual([`start ${image}`, `connect ${startedConnectionString}`, 'open Orders', 'dispose client', 'stop kernel']);
    });

    it('should stop the kernel even when disposing the client fails', async () => {
        const given = a_fixture_environment();
        const disposeFailure = new Error('dispose failed');
        given.client.dispose = () => { throw disposeFailure; };
        const fixture = await startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies);

        await expect(fixture.stop()).rejects.toBe(disposeFailure);
        expect(given.container.stop).toHaveBeenCalledOnce();
    });
});
