// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { startChronicleKernelFixture } from '../ChronicleKernelFixture.js';
import { a_fixture_environment } from './given/a_fixture_environment.fixture.js';

describe('when stopping a kernel', () => {
    it('should share cleanup with a stop call made by client disposal', async () => {
        const given = a_fixture_environment();
        const fixture = await startChronicleKernelFixture({ launcher: given.launcher }, given.dependencies);
        let reentrantStop: Promise<void> | undefined;
        const dispose = vi.fn().mockImplementationOnce(() => { reentrantStop = fixture.stop(); });
        given.client.dispose = dispose;

        const stop = fixture.stop();
        await stop;
        await reentrantStop;

        expect(dispose).toHaveBeenCalledOnce();
        expect(given.container.stop).toHaveBeenCalledOnce();
        expect(reentrantStop).toBe(stop);
    });
});
