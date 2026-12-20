// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { status } from '@grpc/grpc-js';
import { EventTypeId } from '../events/EventTypeId.js';
import { createLogger } from '../logging/createLogger.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import type { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';
import { ImplicitSubscriptionIdentifierInUse } from './ImplicitSubscriptionIdentifierInUse.js';
import { ImplicitSubscriptionIsConstrained } from './ImplicitSubscriptionIsConstrained.js';
import type { IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/** The event types the kernel forwarded before a send, per source store it acknowledged; undefined when they could not be read. */
type Acknowledged = Map<string, ReadonlySet<string> | undefined>;

/**
 * Keeps the implicit subscription from one target store to each source store covering what every contributor
 * currently needs. One instance is shared by all namespaces of a target store, because the subscription belongs to the store.
 *
 * The subscription is identified by the name of its source store, as the .NET client does, so clients of either share it.
 * The kernel replaces a subscription by identifier, and other clients - another service, or an older replica during a
 * rolling deploy - may need event types this one does not know. Every send therefore carries the event types the kernel
 * already has for the subscription as well as what this client needs, so a send only ever widens it. A subscription
 * with the identifier that reads another source store is not this one, and is never replaced. When this client may not
 * read the target store's subscriptions, it sends only what it needs, as clients did before, and warns once per source.
 *
 * A send carries only event types, which the client cannot narrow by named tags, source namespaces or pinned generation
 * delivery. A subscription constrained by any of them is therefore never replaced: replacing it would drop the constraint
 * and the event types it forwards for other clients, so the send fails with {@link ImplicitSubscriptionIsConstrained}.
 * Event types of an unconstrained definition this client does not know are sent with their first generation.
 *
 * It never removes a subscription: the kernel applies a removal after acknowledging it, so a later send could be erased by
 * it. It narrows one only to withdraw what a runtime registration added when the registration fails, best effort: the
 * event types that registration added that the kernel did not forward before its send and no remaining contribution
 * needs. An event type another client added between that send and the withdrawal is withdrawn too when it is one of
 * them, and a withdrawal that would leave no event types is skipped. Merging registrations in the kernel
 * (Cratis/Chronicle#6547) is the real fix.
 */
export class ImplicitSubscriptions {
    private readonly _contributions = new Map<string, readonly ImplicitSubscription[]>();
    private readonly _warnedUnreadable = new Set<string>();
    private readonly _logger: ReturnType<typeof createLogger>;
    private _sending: Promise<void> = Promise.resolve();

    constructor(private readonly _subscriptions: IEventStoreSubscriptions, logger?: IChronicleLogger) {
        this._logger = createLogger('@cratis/chronicle/ImplicitSubscriptions', logger);
    }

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
     * Subscribes to the source stores a runtime registration needs, then registers it. When subscribing or registration
     * fails, its needs are withdrawn so later sends do not carry them on its behalf, and the event types it added to the
     * subscriptions the kernel acknowledged are withdrawn from them, best effort.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>): Promise<void> {
        if (planned.length === 0) return register();
        this._contributions.set(contributor, planned);
        const acknowledged: Acknowledged = new Map();
        try {
            await this.send(planned.map(subscription => subscription.sourceEventStore), acknowledged);
            await register();
        } catch (error) {
            this._contributions.delete(contributor);
            await this.withdraw(planned, acknowledged);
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

    private send(sources: readonly string[], acknowledged: Acknowledged = new Map()): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        return this.serialize(async () => {
            const union = this.union();
            const needed = [...new Set(sources)].filter(source => union.has(source)).sort();
            if (needed.length === 0) return;
            const existing = await this.existing(needed);
            // Every source is checked before any is sent, so a refused one leaves the others untouched too.
            const existingTypes = new Map(needed.map(source => [source, replaceableEventTypes(source, existing?.get(source))]));
            for (const source of needed) {
                await this._subscriptions.subscribe(source, source, builder => configure(builder, union.get(source)!, existingTypes.get(source)!));
                acknowledged.set(source, existing ? existingTypes.get(source) : undefined);
            }
        });
    }

    private withdraw(planned: readonly ImplicitSubscription[], acknowledged: Acknowledged): Promise<void> {
        const sending = this.serialize(async () => {
            const withdrawn = this.withdrawable(planned, acknowledged);
            if (withdrawn.size === 0) return;
            const current = new Map((await this._subscriptions.getAll()).map(definition => [definition.id.value, definition]));
            for (const [source, types] of withdrawn) {
                const kept = keptEventTypes(source, current.get(source), types);
                if (kept) await this._subscriptions.subscribe(source, source, builder => kept.forEach(type => builder.withEventType(new EventTypeId(type))));
            }
        });
        // Best effort: whatever fails here must not hide why the registration failed.
        return sending.catch(() => this._logger.warn('Could not withdraw the event types of a failed registration from the subscriptions to its source stores'));
    }

    private withdrawable(planned: readonly ImplicitSubscription[], acknowledged: Acknowledged): Map<string, Set<string>> {
        const remaining = [...this._contributions.values()].flat();
        const withdrawn = new Map<string, Set<string>>();
        for (const [source, before] of acknowledged) {
            const others = remaining.filter(subscription => subscription.sourceEventStore === source);
            // A contribution without event types needs every event type the client knows, which cannot be told apart here.
            if (!before || others.some(subscription => subscription.eventTypes.length === 0)) continue;
            const needed = new Set(others.flatMap(subscription => subscription.eventTypes.map(type => type.value)));
            const added = planned.filter(subscription => subscription.sourceEventStore === source)
                .flatMap(subscription => subscription.eventTypes.map(type => type.value))
                .filter(type => !before.has(type) && !needed.has(type));
            if (added.length > 0) withdrawn.set(source, new Set(added));
        }
        return withdrawn;
    }

    private serialize(operation: () => Promise<void>): Promise<void> {
        const running = this._sending.then(operation);
        this._sending = running.catch(() => undefined);
        return running;
    }

    private async existing(sources: readonly string[]): Promise<Map<string, EventStoreSubscriptionDefinition> | undefined> {
        try {
            return new Map((await this._subscriptions.getAll()).map(definition => [definition.id.value, definition]));
        } catch (error) {
            if (!isNotPermitted(error)) throw error;
            for (const source of sources.filter(source => !this._warnedUnreadable.has(source))) {
                this._warnedUnreadable.add(source);
                this._logger.warn('Cannot read the subscriptions of the target store; subscribing with only the event types this client needs, which may replace those other clients need', { sourceEventStore: source });
            }
            return undefined;
        }
    }
}

function isNotPermitted(error: unknown): boolean {
    const code = (error as { code?: unknown } | undefined)?.code;
    return code === status.PERMISSION_DENIED || code === status.UNAUTHENTICATED;
}

function replaceableEventTypes(source: string, existing: EventStoreSubscriptionDefinition | undefined): Set<string> {
    if (existing && existing.sourceEventStore !== source) {
        throw new ImplicitSubscriptionIdentifierInUse(source, existing.sourceEventStore);
    }
    if (existing?.isConstrained) throw new ImplicitSubscriptionIsConstrained(source, existing.constraints);
    // A definition without event types forwards none of them, so it adds nothing; it is not a wildcard.
    return new Set(existing?.eventTypes.map(type => type.id.value) ?? []);
}

/** Gets what a definition keeps once event types are withdrawn, or undefined when it should be left as it is. */
function keptEventTypes(source: string, definition: EventStoreSubscriptionDefinition | undefined, withdrawn: Set<string>): string[] | undefined {
    if (definition?.sourceEventStore !== source || definition.isConstrained) return undefined;
    const kept = definition.eventTypes.map(type => type.id.value).filter(type => !withdrawn.has(type));
    // Without event types the builder subscribes to every event type this client knows, so an emptied one is left.
    const narrows = kept.length > 0 && kept.length < definition.eventTypes.length;
    return narrows ? kept.sort() : undefined;
}

function configure(builder: IEventStoreSubscriptionBuilder, needed: Set<string>, existing: Set<string>): void {
    // With no event types the builder subscribes to every event type this client knows. Adding the existing ones would make
    // that list explicit and lose the fallback, so the fallback is expanded first: the builder's own result before any is added.
    const own = needed.size === 0 && existing.size > 0 ? builder.build().eventTypes.map(type => type.id.value) : [...needed];
    const types = new Set([...own, ...existing]);
    [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type)));
}
