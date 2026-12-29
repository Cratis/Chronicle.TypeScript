// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ObservationState } from '@cratis/chronicle.contracts';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { EventBatch, observes } from '../../../observation/index.js';
import { reducer } from '../../reducer.js';
import { appended, observeReducerMessages, page } from '../given/observe_reducer_messages.js';

@eventType('reducer-map-state-price-set')
class PriceSet {
    constructor(readonly sku: string = '', readonly price: number = 0) {}
}

describe('when a reducer returns state containing a native Map', () => {
    it('fails a per-event partition without writing empty objects or advancing past the failing event', async () => {
        @reducer('per-event-map-prices')
        class MapPrices {
            priceSet(event: PriceSet, current: { prices: Map<string, number> } | undefined) {
                if (event.sku === 'bad') {
                    return { prices: new Map([[event.sku, event.price]]) };
                }
                return current ?? { ok: true };
            }
        }

        const { results } = await observeReducerMessages(MapPrices, [PriceSet], [
            page(1n, {
                item: {
                    events: [
                        appended('reducer-map-state-price-set', 'item', 1n, { sku: 'ok', price: 5 }),
                        appended('reducer-map-state-price-set', 'item', 2n, { sku: 'bad', price: 10 })
                    ]
                }
            })
        ]);

        const partition = results[0].Partitions[0];
        expect(partition.State).toBe(ObservationState.Failed);
        expect(partition.ReadModelState).toBe('');
        expect(partition.LastSuccessfulObservation).toBe(1n);
        expect(partition.ExceptionMessages).toEqual([expect.stringMatching(/prices.*Map/)]);
    });

    it('fails a batch partition without writing empty objects', async () => {
        @reducer('batch-map-prices')
        class BatchMapPrices {
            @observes(PriceSet)
            reduce(events: EventBatch) {
                const prices = new Map<string, number>();
                for (const entry of events.events) {
                    const priceSet = entry.event as PriceSet;
                    prices.set(priceSet.sku, priceSet.price);
                }
                return { prices };
            }
        }

        const { results } = await observeReducerMessages(BatchMapPrices, [PriceSet], [
            page(2n, {
                item: { events: [appended('reducer-map-state-price-set', 'item', 1n, { sku: 'a', price: 5 })] }
            })
        ]);

        const partition = results[0].Partitions[0];
        expect(partition.State).toBe(ObservationState.Failed);
        expect(partition.ReadModelState).toBe('');
        expect(partition.ExceptionMessages).toEqual([expect.stringMatching(/prices.*Map/)]);
    });
});
