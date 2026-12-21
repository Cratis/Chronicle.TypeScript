// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { occurrenceHandler, trigger, TriggerNotValid } from '../../index.js';
import { an_event_store, noArtifacts } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {}

@occurrenceHandler(OrderPlaced)
class OrderPlacedHandler { handle() {} }

describe('when discovering a handler without a trigger', () => {
    it('should refuse the declarations without sending them to the kernel', async () => {
        const { store, kernel } = an_event_store({ ...noArtifacts, occurrenceHandlers: [OrderPlacedHandler] });
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(TriggerNotValid);
        expect(kernel.calls).toEqual([]);
    });
});
