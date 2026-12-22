// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { OccurrencesNotSupported, trigger } from '../../index.js';
import { an_event_store } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {}

describe('when using a connection without the newer occurrence operations', () => {
    it('should refuse registration and retry before sending either operation', async () => {
        const { store, kernel } = an_event_store();
        Reflect.deleteProperty(kernel.connection.occurrences, 'registerTriggers');
        Reflect.deleteProperty(kernel.connection.occurrences, 'retryQuarantinedOccurrence');

        const results = await Promise.allSettled([
            store.registerArtifacts(),
            store.occurrences.retryQuarantined!('order-placed', 'occurrence-1')
        ]);

        expect(results).toEqual([
            { status: 'rejected', reason: expect.any(OccurrencesNotSupported) },
            { status: 'rejected', reason: expect.any(OccurrencesNotSupported) }
        ]);
        expect(kernel.calls).toEqual([]);
    });
});
