// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeId } from '../events/EventTypeId.js';
import type { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import type { IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/** How long a rollback waits for the kernel to apply the removal of a subscription it created. */
export interface RemovalWait {
    /** The time between two reads of the subscriptions. */
    readonly intervalMs: number;

    /** The time after which the send queue is released even if the kernel still lists the subscription. */
    readonly timeoutMs: number;
}

const defaultRemovalWait: RemovalWait = { intervalMs: 100, timeoutMs: 10_000 };

/** The subscription a runtime registration replaced: its definition, or null when there was none. */
type Replaced = EventStoreSubscriptionDefinition | null;

/**
 * Keeps the implicit subscription from one target store to each source store covering what every contributor
 * currently needs. The kernel replaces a subscription by identifier, so every send carries the whole union; one
 * instance is shared by all namespaces of a target store, because the subscription belongs to the store.
 *
 * A source store that a registration pass no longer needs keeps its last subscription. A rejected runtime registration
 * that was the only reader of a source store puts back the subscription its send replaced: it sends the earlier
 * definition again, or, when there was none, removes the subscription and holds later sends until the kernel no longer
 * lists it, because the kernel applies a removal after acknowledging it and could otherwise erase a later send.
 */
export class ImplicitSubscriptions {
    private readonly _contributions = new Map<string, readonly ImplicitSubscription[]>();
    // Runtime registrations whose outcome is not known yet.
    private readonly _unsettled = new Set<string>();
    // What the first send by unsettled runtime registrations replaced, for each source store nothing settled needs.
    private readonly _replaced = new Map<string, Replaced>();
    private _sending: Promise<void> = Promise.resolve();

    constructor(
        private readonly _subscriptions: IEventStoreSubscriptions,
        private readonly _removalWait: RemovalWait = defaultRemovalWait
    ) {}

    /**
     * Replaces what a registration pass needs and sends the subscription to every source store anyone needs,
     * so a pass after a reconnect also restores what runtime registrations added.
     * @param contributor - Identifies the pass, such as its namespace.
     * @param planned - The subscriptions the pass plans.
     */
    replace(contributor: string, planned: readonly ImplicitSubscription[]): Promise<void> {
        this._contributions.set(contributor, planned);
        const needed = [...this.union().keys()];
        // A source a pass needs keeps a subscription; one the pass later drops keeps its last, not an older one.
        for (const source of needed) this._replaced.delete(source);
        return this.send(needed);
    }

    /**
     * Subscribes to the source stores a runtime registration needs, then registers it. When registration fails,
     * its needs are withdrawn: a subscription others still need is sent again with what they need, and one only it
     * needed is put back as it was before.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>): Promise<void> {
        if (planned.length === 0) return register();
        const sources = planned.map(subscription => subscription.sourceEventStore);
        const changed = new Set<string>();
        this._contributions.set(contributor, planned);
        this._unsettled.add(contributor);
        try {
            await this.send(sources, source => changed.add(source), async (source, existing) => {
                // Record what the first send to a source nothing settled needs replaces, so a rejection can put it back.
                if (this.union(this._unsettled).has(source) || this._replaced.has(source)) return;
                const previous = await existing(source);
                if (previous !== undefined) this._replaced.set(source, previous);
            });
            await register();
        } catch (error) {
            this._contributions.delete(contributor);
            this._unsettled.delete(contributor);
            // Only subscriptions the kernel acknowledged were changed.
            const stillNeeded = this.union();
            const restore = [...changed].filter(source => stillNeeded.has(source));
            const putBack = [...changed].filter(source => !stillNeeded.has(source));
            // Best effort: the registration error is what the caller needs; a later pass resends the union anyway.
            if (restore.length > 0) await this.send(restore).catch(() => undefined);
            if (putBack.length > 0) await this.putBack(putBack).catch(() => undefined);
            throw error;
        }
        // A registered contributor needs its sources for good; what its send replaced no longer matters.
        this._unsettled.delete(contributor);
        for (const source of sources) this._replaced.delete(source);
    }

    private union(without?: ReadonlySet<string>): Map<string, Set<string>> {
        const union = new Map<string, Set<string>>();
        for (const [contributor, planned] of this._contributions) {
            if (without?.has(contributor)) continue;
            for (const { sourceEventStore, eventTypes } of planned) {
                let types = union.get(sourceEventStore);
                if (!types) union.set(sourceEventStore, types = new Set());
                for (const type of eventTypes) types.add(type.value);
            }
        }
        return union;
    }

    private send(
        sources: readonly string[],
        acknowledged?: (source: string) => void,
        beforeSending?: (source: string, existing: (source: string) => Promise<Replaced | undefined>) => Promise<void>): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        return this.enqueue(async () => {
            const existing = this.existingReader();
            for (const source of [...new Set(sources)].sort()) {
                // A needed source is subscribed even without specific event types, as when its projections read all events.
                const types = this.union().get(source);
                if (!types) continue;
                await beforeSending?.(source, existing);
                await this._subscriptions.subscribe(source, source,
                    builder => [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type))));
                acknowledged?.(source);
            }
        });
    }

    private putBack(sources: readonly string[]): Promise<void> {
        return this.enqueue(async () => {
            for (const source of [...sources].sort()) {
                // A registration that started meanwhile needs it and settles it; without a record nothing is known to put back.
                if (this.union().has(source) || !this._replaced.has(source)) continue;
                const previous = this._replaced.get(source);
                this._replaced.delete(source);
                if (previous) {
                    await this._subscriptions.subscribe(source, source,
                        builder => previous.eventTypes.forEach(type => builder.withEventType(type.id)));
                } else {
                    await this._subscriptions.unsubscribe(source);
                    await this.untilRemoved(source);
                }
            }
        });
    }

    /** Waits, within the removal wait, until the kernel no longer lists the subscription, so a later send is not erased. */
    private async untilRemoved(source: string): Promise<void> {
        const deadline = Date.now() + this._removalWait.timeoutMs;
        while ((await this._subscriptions.getAll()).some(definition => definition.id.value === source)) {
            if (Date.now() >= deadline) return;
            await new Promise(resolve => setTimeout(resolve, this._removalWait.intervalMs));
        }
    }

    /**
     * Reads the existing subscriptions at most once per send, and only when asked. A failed read gives undefined:
     * nothing is known to put back, and the send itself goes ahead.
     */
    private existingReader(): (source: string) => Promise<Replaced | undefined> {
        let all: Promise<EventStoreSubscriptionDefinition[] | undefined> | undefined;
        return async source => {
            const definitions = await (all ??= this._subscriptions.getAll().catch(() => undefined));
            return definitions && (definitions.find(definition => definition.id.value === source) ?? null);
        };
    }

    private enqueue(work: () => Promise<void>): Promise<void> {
        const sending = this._sending.then(work);
        this._sending = sending.catch(() => undefined);
        return sending;
    }
}
