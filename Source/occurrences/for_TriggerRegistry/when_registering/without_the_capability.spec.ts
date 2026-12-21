// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { OccurrencesNotSupported, trigger } from '../../index.js';
import { an_event_store } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {}

describe('when registering triggers without the occurrence capability', () => {
    it('should refuse before sending the registration', async () => {
        const { store, kernel } = an_event_store();
        kernel.capabilities = [];
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(OccurrencesNotSupported);
        expect(kernel.calls).toEqual([]);
    });
});
