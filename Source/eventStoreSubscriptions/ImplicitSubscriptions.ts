// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeId } from '../events/EventTypeId.js';
import type { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import { ImplicitSubscriptionIdentifierInUse } from './ImplicitSubscriptionIdentifierInUse.js';
import type { IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/**
 * Keeps the implicit subscription from one target store to each source store covering what every contributor
 * currently needs. One instance is shared by all namespaces of a target store, because the subscription belongs to the store.
 *
 * The subscription is identified by the name of its source store, as the .NET client does, so clients of either share it.
 * The kernel replaces a subscription by identifier, and other clients - another service, or an older replica during a
 * rolling deploy - may need event types this one does not know. Every send therefore carries the event types the kernel
 * already has for the subscription as well as what this client needs, so a subscription only ever widens. A subscription
 * with the identifier that reads another source store is not this one, and is never replaced.
 *
 * It never removes a subscription: the kernel applies a removal after acknowledging it, so a later send could be erased
 * by it, and the subscription may be shared. The only narrowing is undoing what a rejected runtime registration added.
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
     * its needs are withdrawn and each subscription it changed is sent again without the event types it added.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>): Promise<void> {
        if (planned.length === 0) return register();
        // The event types each acknowledged subscription had on the kernel before this registration changed it.
        const changed = new Map<string, Set<string>>();
        this._contributions.set(contributor, planned);
        try {
            await this.send(planned.map(subscription => subscription.sourceEventStore), (source, before) => changed.set(source, before));
            await register();
        } catch (error) {
            this._contributions.delete(contributor);
            const withdrawn = addedEventTypes(planned, changed, this.union());
            // Best effort: the registration error is what the caller needs; a later pass resends the union anyway.
            if (withdrawn.size > 0) await this.send([...withdrawn.keys()], undefined, withdrawn).catch(() => undefined);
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

    private send(sources: readonly string[], acknowledged?: (source: string, before: Set<string>) => void, withdrawn?: Map<string, Set<string>>): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        const sending = this._sending.then(async () => {
            const union = this.union();
            const needed = [...new Set(sources)].filter(source => union.has(source)).sort();
            if (needed.length === 0) return;
            const existing = new Map((await this._subscriptions.getAll()).map(definition => [definition.id.value, definition]));
            for (const source of needed) {
                const before = existingEventTypes(source, existing.get(source));
                const types = sendableEventTypes(union.get(source)!, before, withdrawn?.get(source));
                await this._subscriptions.subscribe(source, source,
                    builder => [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type))));
                acknowledged?.(source, before);
            }
        });
        this._sending = sending.catch(() => undefined);
        return sending;
    }
}

/**
 * Gets the event types a registration added to each subscription it changed that nothing still needs. Only subscriptions
 * the kernel acknowledged were changed; one nothing else needs keeps its definition.
 * @param planned - The subscriptions the registration needed.
 * @param changed - The event types each changed subscription had before, by source store.
 * @param stillNeeded - What the remaining contributors need, by source store.
 * @returns The event types to withdraw, by source store.
 */
function addedEventTypes(planned: readonly ImplicitSubscription[], changed: Map<string, Set<string>>, stillNeeded: Map<string, Set<string>>): Map<string, Set<string>> {
    const withdrawn = new Map<string, Set<string>>();
    for (const { sourceEventStore, eventTypes } of planned) {
        const before = changed.get(sourceEventStore);
        const needed = stillNeeded.get(sourceEventStore);
        if (!before || !needed) continue;
        withdrawn.set(sourceEventStore, new Set(eventTypes.map(type => type.value).filter(type => !before.has(type) && !needed.has(type))));
    }
    return withdrawn;
}

function existingEventTypes(source: string, existing: EventStoreSubscriptionDefinition | undefined): Set<string> {
    if (existing && existing.sourceEventStore !== source) {
        throw new ImplicitSubscriptionIdentifierInUse(source, existing.sourceEventStore);
    }
    return new Set(existing?.eventTypes.map(type => type.id.value) ?? []);
}

function sendableEventTypes(needed: Set<string>, existing: Set<string>, withdrawn: Set<string> | undefined): Set<string> {
    // A source needed without specific event types is subscribed with every event type this client knows.
    if (needed.size === 0) return needed;
    const kept = [...existing].filter(type => !withdrawn?.has(type));
    return new Set([...needed, ...kept]);
}
