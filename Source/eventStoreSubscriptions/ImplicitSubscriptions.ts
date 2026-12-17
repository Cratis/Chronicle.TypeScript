// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeId } from '../events/EventTypeId.js';
import type { IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/**
 * Keeps the implicit subscription to each source store covering every event type the client has asked for,
 * so a projection registered at runtime extends the subscription instead of replacing it.
 */
export class ImplicitSubscriptions {
    private readonly _subscribed = new Map<string, ReadonlySet<string>>();
    private _sending: Promise<void> = Promise.resolve();

    constructor(private readonly _subscriptions: IEventStoreSubscriptions) {}

    /** Sends every planned subscription, each with all event types known for its source store. */
    subscribeAll(planned: readonly ImplicitSubscription[]): Promise<void> {
        return this.send(planned, false);
    }

    /** Sends only the planned subscriptions that add event types the source store subscription does not carry yet. */
    extend(planned: readonly ImplicitSubscription[]): Promise<void> {
        return this.send(planned, true);
    }

    private send(planned: readonly ImplicitSubscription[], onlyWhenExtended: boolean): Promise<void> {
        // One at a time, so a smaller set computed earlier never reaches the kernel after a larger one.
        const sending = this._sending.then(async () => {
            for (const { sourceEventStore, eventTypes } of planned) {
                const known = this._subscribed.get(sourceEventStore) ?? new Set<string>();
                const merged = new Set([...known, ...eventTypes.map(type => type.value)]);
                if (onlyWhenExtended && merged.size === known.size) continue;
                await this._subscriptions.subscribe(sourceEventStore, sourceEventStore,
                    builder => [...merged].sort().forEach(type => builder.withEventType(new EventTypeId(type))));
                this._subscribed.set(sourceEventStore, merged);
            }
        });
        this._sending = sending.catch(() => undefined);
        return sending;
    }
}
