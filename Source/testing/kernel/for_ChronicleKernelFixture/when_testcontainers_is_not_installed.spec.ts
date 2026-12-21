// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import { TestcontainersNotInstalled } from '../TestcontainersNotInstalled.js';
import { a_fixture_environment } from './given/a_fixture_environment.fixture.js';

const missing = Object.assign(new Error("Cannot find package 'testcontainers'"), { code: 'ERR_MODULE_NOT_FOUND' });

describe('when testcontainers is not installed', () => {
    it('should name the package and the environment variable to set instead, without creating a client', async () => {
        const given = a_fixture_environment();
        const loadModule = async () => { throw missing; };

        const error = await startChronicleKernelFixture({}, { ...given.dependencies, loadModule }).catch(caught => caught);

        expect(error).toBeInstanceOf(TestcontainersNotInstalled);
        expect((error as Error).message).toContain('CHRONICLE_INTEGRATION_CONNECTION_STRING');
        expect((error as Error).cause).toBe(missing);
        expect(given.createClient).not.toHaveBeenCalled();
    });

    it('should rethrow other failures to load the package unchanged', async () => {
        const given = a_fixture_environment();
        const broken = new SyntaxError('broken package');
        const loadModule = async () => { throw broken; };

        await expect(startChronicleKernelFixture({}, { ...given.dependencies, loadModule })).rejects.toBe(broken);
    });
});
