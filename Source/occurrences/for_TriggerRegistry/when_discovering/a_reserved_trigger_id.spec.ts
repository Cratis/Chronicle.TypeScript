// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { trigger, TriggerNotValid } from '../../index.js';
import { an_event_store, noArtifacts } from '../given/an_event_store.js';

describe('when discovering a reserved trigger id', () => {
    it.each(['startup', 'shutdown'])('should refuse %s without sending it to the kernel', async id => {
        @trigger(id)
        class OrderPlaced {}

        const { store, kernel } = an_event_store({ ...noArtifacts, triggers: [OrderPlaced] });
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(TriggerNotValid);
        expect(kernel.calls).toEqual([]);
    });
});
