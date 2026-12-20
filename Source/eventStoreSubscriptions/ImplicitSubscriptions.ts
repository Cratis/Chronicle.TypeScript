// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { status } from '@grpc/grpc-js';
import { audienceTagName } from '../events/EventTags.js';
import { NamedTag } from '../events/NamedTag.js';
import { EventTypeId } from '../events/EventTypeId.js';
import { createLogger } from '../logging/createLogger.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import type { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';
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
 * with the identifier that reads another source store is not this one, and is never replaced. When this client may not
 * read the target store's subscriptions, it sends only what it needs, as clients did before, and warns once per source.
 *
 * It never removes or narrows a subscription: the kernel applies a removal after acknowledging it, so a later send could
 * be erased by it, and another client may need what this one does not. A runtime registration the kernel rejects
 * therefore leaves the event types it subscribed to in place; forwarding more event types than needed is harmless.
 *
 * Known limitation: a send carries only the configured audiences and event types, not the filters from the existing
 * definition. An existing constrained definition is therefore not merged: forwarding its
 * event types without the constraint would deliver more than it allowed. The send carries only what this client needs,
 * as every send did before, replacing the constraint and those event types, and the client warns once per source store.
 * Event types of an unconstrained definition this client does not know are sent with their first generation. Merging
 * registrations in the kernel (Cratis/Chronicle#6547) is the real fix.
 */
export class ImplicitSubscriptions {
    private readonly _contributions = new Map<string, readonly ImplicitSubscription[]>();
    private readonly _warnedUnreadable = new Set<string>();
    private readonly _warnedConstrained = new Set<string>();
    private readonly _logger: ReturnType<typeof createLogger>;
    private _sending: Promise<void> = Promise.resolve();

    constructor(private readonly _subscriptions: IEventStoreSubscriptions, logger?: IChronicleLogger,
        private readonly _audiences: Readonly<Record<string, readonly string[]>> = {}) {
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
     * fails, its needs are withdrawn so later sends do not carry them on its behalf; what the kernel acknowledged stays.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>): Promise<void> {
        if (planned.length === 0) return register();
        this._contributions.set(contributor, planned);
        try {
            await this.send(planned.map(subscription => subscription.sourceEventStore));
            await register();
        } catch (error) {
            this._contributions.delete(contributor);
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

    private send(sources: readonly string[]): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        const sending = this._sending.then(async () => {
            const union = this.union();
            const needed = [...new Set(sources)].filter(source => union.has(source)).sort();
            if (needed.length === 0) return;
            const existing = await this.existing(needed);
            for (const source of needed) {
                const existingTypes = this.mergeableEventTypes(source, existing.get(source));
                const configureSubscription = (builder: IEventStoreSubscriptionBuilder) => configure(builder, union.get(source)!, existingTypes);
                const values = Object.hasOwn(this._audiences, source) ? this._audiences[source] : undefined;
                const audiences = [...new Set((values ?? []).map(value => value.trim()).filter(Boolean))];
                if (audiences.length > 0) {
                    await this._subscriptions.subscribe(source, source, configureSubscription, audiences.map(value => new NamedTag(audienceTagName, value)));
                } else {
                    await this._subscriptions.subscribe(source, source, configureSubscription);
                }
            }
        });
        this._sending = sending.catch(() => undefined);
        return sending;
    }

    private mergeableEventTypes(source: string, existing: EventStoreSubscriptionDefinition | undefined): Set<string> {
        const types = existingEventTypes(source, existing);
        if (!existing?.isConstrained) return types;
        // Do not assume the existing constraint matches this client’s filters (Cratis/Chronicle#6547).
        if (!this._warnedConstrained.has(source)) {
            this._warnedConstrained.add(source);
            this._logger.warn('The subscription to the source store is constrained by named tags, source namespaces or pinned generation delivery and was not merged; subscribing with only the event types this client needs', { sourceEventStore: source });
        }
        return new Set();
    }

    private async existing(sources: readonly string[]): Promise<Map<string, EventStoreSubscriptionDefinition>> {
        try {
            return new Map((await this._subscriptions.getAll()).map(definition => [definition.id.value, definition]));
        } catch (error) {
            if (!isNotPermitted(error)) throw error;
            for (const source of sources.filter(source => !this._warnedUnreadable.has(source))) {
                this._warnedUnreadable.add(source);
                this._logger.warn('Cannot read the subscriptions of the target store; subscribing with only the event types this client needs, which may replace those other clients need', { sourceEventStore: source });
            }
            return new Map();
        }
    }
}

function isNotPermitted(error: unknown): boolean {
    const code = (error as { code?: unknown } | undefined)?.code;
    return code === status.PERMISSION_DENIED || code === status.UNAUTHENTICATED;
}

function existingEventTypes(source: string, existing: EventStoreSubscriptionDefinition | undefined): Set<string> {
    if (existing && existing.sourceEventStore !== source) {
        throw new ImplicitSubscriptionIdentifierInUse(source, existing.sourceEventStore);
    }
    // A definition without event types forwards none of them, so it adds nothing; it is not a wildcard.
    return new Set(existing?.eventTypes.map(type => type.id.value) ?? []);
}

function configure(builder: IEventStoreSubscriptionBuilder, needed: Set<string>, existing: Set<string>): void {
    // With no event types the builder subscribes to every event type this client knows. Adding the existing ones would make
    // that list explicit and lose the fallback, so the fallback is expanded first: the builder's own result before any is added.
    const own = needed.size === 0 && existing.size > 0 ? builder.build().eventTypes.map(type => type.id.value) : [...needed];
    const types = new Set([...own, ...existing]);
    [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type)));
}
