// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { trigger, TriggerNotValid } from '../../index.js';
import { an_event_store } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {}

@trigger('order-placed')
class OrderPlacedAgain {}

describe('when discovering duplicate trigger ids', () => {
    it('should refuse the declarations without sending them to the kernel', async () => {
        const { store, kernel } = an_event_store();
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(TriggerNotValid);
        expect(kernel.calls).toEqual([]);
    });
});
