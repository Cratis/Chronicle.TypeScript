// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import type { ChronicleKernelFixtureOptions } from '../ChronicleKernelFixtureOptions.js';
import { a_fixture_environment, startedConnectionString } from './given/a_fixture_environment.fixture.js';

const explicit = 'chronicle://explicit:35000';
const fromDefaultVariable = 'chronicle://from-default-variable:35000';
const fromCustomVariable = 'chronicle://from-custom-variable:35000';
const environment = { CHRONICLE_INTEGRATION_CONNECTION_STRING: fromDefaultVariable, MY_KERNEL: fromCustomVariable };

describe('when choosing a kernel', () => {
    it.each<[string, ChronicleKernelFixtureOptions, Record<string, string | undefined>, string]>([
        ['an explicit connection string over the environment', { connectionString: explicit }, environment, explicit],
        ['the default environment variable', {}, environment, fromDefaultVariable],
        ['a custom environment variable', { connectionStringEnvironmentVariable: 'MY_KERNEL' }, environment, fromCustomVariable],
        ['a started kernel when the variable is empty', {}, { CHRONICLE_INTEGRATION_CONNECTION_STRING: '' }, startedConnectionString],
        ['a started kernel when nothing is configured', {}, {}, startedConnectionString]
    ])('should use %s', async (_, options, variables, expected) => {
        const given = a_fixture_environment(variables);
        const fixture = await startChronicleKernelFixture({ ...options, launcher: given.launcher }, given.dependencies);

        expect(fixture.connectionString).toBe(expected);
        expect(given.createClient).toHaveBeenCalledWith(expected, undefined);
        expect(fixture.ownsKernel).toBe(expected === startedConnectionString);
        expect(given.launcher).toHaveBeenCalledTimes(expected === startedConnectionString ? 1 : 0);
    });

    it('should leave an already-running kernel running when stopped', async () => {
        const given = a_fixture_environment(environment);
        const fixture = await startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies);

        await fixture.stop();

        expect(given.steps).toEqual([`connect ${fromDefaultVariable}`, expect.stringMatching(/^open IntegrationSpecs/), 'dispose client']);
    });
});
