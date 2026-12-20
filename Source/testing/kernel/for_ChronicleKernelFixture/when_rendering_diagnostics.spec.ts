// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import { a_fixture_environment } from './given/a_fixture_environment.fixture.js';

const marker = 'fixture-diagnostics-placeholder';
const connectionString = `chronicle://fixture-user:${marker}@fixture.example:35000`;

describe('when rendering diagnostics', () => {
    it.each([false, true])('should omit credentials whether or not the fixture owns the kernel (ownsKernel=%s)', async ownsKernel => {
        const given = a_fixture_environment();
        Object.assign(given.client, { diagnostics: marker });
        Object.assign(given.eventStore, { diagnostics: marker });
        const options = ownsKernel
            ? { launcher: async () => ({ ...given.container, connectionString }) }
            : { connectionString };
        const fixture = await startChronicleKernelFixture(options, given.dependencies);

        expect({
            connectionString: fixture.connectionString.includes(marker),
            json: JSON.stringify(fixture).includes(marker),
            inspect: inspect(fixture).includes(marker),
            inspectWithoutCustomFormatter: inspect(fixture, { customInspect: false, showHidden: true }).includes(marker)
        }).toEqual({ connectionString: false, json: false, inspect: false, inspectWithoutCustomFormatter: false });
    });
});
