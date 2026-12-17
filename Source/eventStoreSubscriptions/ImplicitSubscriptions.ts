// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeId } from '../events/EventTypeId.js';
import type { IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/**
 * Keeps the implicit subscription from one target store to each source store covering what every contributor
 * currently needs. The kernel replaces a subscription by identifier, so every send carries the whole union; one
 * instance is shared by all namespaces of a target store, because the subscription belongs to the store.
 *
 * It never removes a subscription: the kernel applies a removal after acknowledging it, so a later send could be
 * erased by it, and the identifier may belong to a subscription this client did not create. A source store that
 * nothing needs any more keeps its last subscription.
 */
export class ImplicitSubscriptions {
    private readonly _contributions = new Map<string, readonly ImplicitSubscription[]>();
    private _sending: Promise<void> = Promise.resolve();

    constructor(private readonly _subscriptions: IEventStoreSubscriptions) {}

    /**
     * Replaces what a registration pass needs and sends the subscription to every source store anyone needs,
     * so a pass after a reconnect also restores what runtime registrations added.
     * @param contributor - Identifies the pass, such as its namespace.
     * @param planned - The subscriptions the pass plans.
     */
    replace(contributor: string, planned: readonly ImplicitSubscription[]): Promise<void> {
        this._contributions.set(contributor, planned);
        return this.send([...this.union().keys()]);
    }

    /**
     * Subscribes to the source stores a runtime registration needs, then registers it. When registration fails,
     * its needs are withdrawn and each subscription it changed is sent again with what the others still need.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>): Promise<void> {
        if (planned.length === 0) return register();
        const sources = planned.map(subscription => subscription.sourceEventStore);
        const changed = new Set<string>();
        this._contributions.set(contributor, planned);
        try {
            await this.send(sources, source => changed.add(source));
            await register();
        } catch (error) {
            this._contributions.delete(contributor);
            // Only subscriptions the kernel acknowledged were changed; one nothing else needs keeps its definition.
            const stillNeeded = this.union();
            const restore = [...changed].filter(source => stillNeeded.has(source));
            // Best effort: the registration error is what the caller needs; a later pass resends the union anyway.
            if (restore.length > 0) await this.send(restore).catch(() => undefined);
            throw error;
        }
    }

    private union(): Map<string, Set<string>> {
        const union = new Map<string, Set<string>>();
        for (const planned of this._contributions.values()) {
            for (const { sourceEventStore, eventTypes } of planned) {
                let types = union.get(sourceEventStore);
                if (!types) union.set(sourceEventStore, types = new Set());
                for (const type of eventTypes) types.add(type.value);
            }
        }
        return union;
    }

    private send(sources: readonly string[], acknowledged?: (source: string) => void): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        const sending = this._sending.then(async () => {
            const union = this.union();
            for (const source of [...new Set(sources)].sort()) {
                // A needed source is subscribed even without specific event types, as when its projections read all events.
                const types = union.get(source);
                if (!types) continue;
                await this._subscriptions.subscribe(source, source,
                    builder => [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type))));
                acknowledged?.(source);
            }
        });
        this._sending = sending.catch(() => undefined);
        return sending;
    }
}
