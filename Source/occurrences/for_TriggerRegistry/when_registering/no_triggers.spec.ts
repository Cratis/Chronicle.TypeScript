// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { an_event_store, noArtifacts } from '../given/an_event_store.js';

describe('when registering without triggers', () => {
    it('should not need an occurrence-capable kernel', async () => {
        const { store, kernel } = an_event_store(noArtifacts);
        kernel.capabilities = [];
        kernel.connection.hasKernelCapability = async () => { throw new Error('No capability check expected'); };
        await store.registerArtifacts();
        expect(kernel.calls).toEqual([]);
    });
});
