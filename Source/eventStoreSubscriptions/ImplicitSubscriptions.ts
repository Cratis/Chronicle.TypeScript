// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { status } from '@grpc/grpc-js';
import { audienceTagName } from '../events/EventTags.js';
import { NamedTag } from '../events/NamedTag.js';
import { EventTypeId } from '../events/EventTypeId.js';
import type { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import type { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';
import type { ImplicitSubscriptionContributions } from './ImplicitSubscriptionContributions.js';
import { ImplicitSubscriptionCannotBeVerified } from './ImplicitSubscriptionCannotBeVerified.js';
import { ImplicitSubscriptionIdentifierInUse } from './ImplicitSubscriptionIdentifierInUse.js';
import { ImplicitSubscriptionIsConstrained } from './ImplicitSubscriptionIsConstrained.js';
import { ImplicitSubscriptionWouldBeNarrowed } from './ImplicitSubscriptionWouldBeNarrowed.js';
import { prepareFilteredSubscription, type IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';
import type { ImplicitSubscription } from './resolveImplicitSubscriptions.js';

/** What one contributor needs, and the projection it is needed for when that was registered at runtime. */
type Needs = { readonly planned: readonly ImplicitSubscription[]; readonly projectionId?: string };

/**
 * Keeps the implicit subscription from one target store to each source store covering what every contributor
 * currently needs. One instance is shared by all namespaces of a target store, because the subscription belongs to the store.
 *
 * The subscription is identified by the name of its source store, as the .NET client does, so clients of either share it.
 * When the kernel takes contributions and the application has its own program identifier, each owner - the registration
 * passes of all namespaces together, and every projection registered at runtime - records what it needs as a contribution
 * of its own (see {@link ImplicitSubscriptionContributions}). Otherwise, and for every source the kernel cannot take a
 * contribution to yet, the subscription is registered directly, as described below.
 *
 * The kernel replaces a subscription by identifier, and other clients - another service, or an older replica during a
 * rolling deploy - may need event types this one does not know. Every send therefore carries the event types the kernel
 * already has for the subscription as well as what this client needs, so a subscription only ever widens. Each source of a
 * send is checked before any is sent, and a send that cannot keep what others need writes nothing:
 * - when this client may not read the target store's subscriptions, it fails with {@link ImplicitSubscriptionCannotBeVerified};
 * - a subscription with the identifier that reads another source store is not this one, and fails with
 *   {@link ImplicitSubscriptionIdentifierInUse};
 * - an existing constraint must be exactly the configured audience filter, with no other restrictions, or the send fails
 *   with {@link ImplicitSubscriptionIsConstrained};
 * - adding a filter to a subscription already forwarding unfiltered event types fails with {@link ImplicitSubscriptionWouldBeNarrowed}.
 * Event types this client does not know are sent with their first generation.
 *
 * A direct registration never removes or narrows a subscription: the kernel applies a removal after acknowledging it, so a
 * later send could be erased by it, and the client cannot tell whether another client now needs an event type. When a
 * runtime registration fails, only this client stops asking for its event types; those its send already added stay on the
 * kernel subscription, and later sends carry them on with the rest of what the kernel has. Forwarding more event types than
 * needed is harmless.
 */
export class ImplicitSubscriptions {
    private readonly _registered = new Map<string, Needs>();
    private readonly _registering = new Set<Needs>();
    private _sending: Promise<void> = Promise.resolve();

    constructor(
        private readonly _subscriptions: IEventStoreSubscriptions,
        private readonly _audiences: Readonly<Record<string, readonly string[]>> = {},
        private readonly _contributions?: ImplicitSubscriptionContributions
    ) {}

    /**
     * Replaces what a registration pass needs and sends the subscription to every source store anyone needs,
     * so a pass after a reconnect also restores what runtime registrations added.
     * @param contributor - Identifies the pass, such as its namespace.
     * @param planned - The subscriptions the pass plans.
     */
    replace(contributor: string, planned: readonly ImplicitSubscription[]): Promise<void> {
        this._registered.set(contributor, { planned });
        return this.send([...this.union().keys()]);
    }

    /**
     * Subscribes to the source stores a runtime registration needs, then registers it. When subscribing or registration
     * fails, its needs are withdrawn: from the kernel when it recorded them as a contribution, and from later sends. What an
     * earlier registration by the same contributor needs stays, as does what the kernel acknowledged for a direct subscription.
     * @param contributor - Identifies the runtime registration.
     * @param planned - The subscriptions the registration needs.
     * @param register - Registers the artifact once the subscriptions are acknowledged.
     * @param projectionId - Identifies the projection in every namespace of the store; the contributor when not given.
     */
    async registerWith(contributor: string, planned: readonly ImplicitSubscription[], register: () => Promise<void>, projectionId = contributor): Promise<void> {
        if (planned.length === 0) return register();
        const needs: Needs = { planned, projectionId };
        const sources = planned.map(subscription => subscription.sourceEventStore);
        this._registering.add(needs);
        try {
            await this.send(sources, projectionId);
            await register();
            this._registered.set(contributor, needs);
            this._registering.delete(needs);
        } catch (error) {
            this._registering.delete(needs);
            await this.restore(sources, projectionId);
            throw error;
        }
    }

    /** What is registered, and what is being registered, which may still replace what is. */
    private needs(): Needs[] {
        return [...this._registered.values(), ...this._registering];
    }

    private union(): Map<string, Set<string>> {
        const union = new Map<string, Set<string>>();
        for (const { planned } of this.needs()) {
            for (const { sourceEventStore, eventTypes } of planned) {
                let types = union.get(sourceEventStore);
                if (!types) union.set(sourceEventStore, types = new Set());
                for (const type of eventTypes) types.add(type.value);
            }
        }
        return union;
    }

    private send(sources: readonly string[], projectionId?: string): Promise<void> {
        // One at a time, each computing the union when it is sent, so an older union never lands after a newer one.
        return this.enqueue(async () => {
            const contributed = await this.contribute(sources, projectionId);
            const union = this.union();
            const needed = [...new Set(sources)].filter(source => union.has(source) && !contributed.has(source)).sort();
            if (needed.length === 0) return;
            const existing = await this.existing(needed);
            const plan = needed.map(source => this.planSubscription(source, union.get(source)!, existing.get(source)));
            const subscribe = plan.some(entry => entry.namedTags.length > 0)
                ? await this.verifiedWriter()
                : this._subscriptions.subscribe.bind(this._subscriptions);
            for (const { source, configureSubscription, namedTags } of plan) {
                if (namedTags.length > 0) await subscribe(source, source, configureSubscription, namedTags);
                else await subscribe(source, source, configureSubscription);
            }
        });
    }

    private enqueue(action: () => Promise<void>): Promise<void> {
        const sending = this._sending.then(action);
        this._sending = sending.catch(() => undefined);
        return sending;
    }

    /**
     * Contributes what each owner needs from the source stores, or only the given projection.
     * @returns The source stores that need no direct subscription.
     */
    private async contribute(sources: readonly string[], projectionId?: string): Promise<Set<string>> {
        const contributed = new Set<string>();
        const contributions = this._contributions;
        if (!contributions || !await contributions.isAvailable()) return contributed;
        const owners = projectionId === undefined ? new Set(this.needs().map(needs => needs.projectionId)) : new Set([projectionId]);
        for (const source of [...new Set(sources)].sort()) {
            if (await this.contributeTo(source, owners, contributions)) contributed.add(source);
        }
        return contributed;
    }

    private async contributeTo(source: string, owners: ReadonlySet<string | undefined>, contributions: ImplicitSubscriptionContributions): Promise<boolean> {
        for (const owner of owners) {
            const needs = this.eventTypesFor(owner, source);
            // A direct subscription covers every owner, so the rest need not contribute once one cannot.
            if (needs.length > 0 && !await contributions.tryContribute(owner, source, needs, this.filterFor(source))) return false;
        }
        return true;
    }

    private restore(sources: readonly string[], projectionId: string): Promise<void> {
        return this.enqueue(async () => {
            for (const source of new Set(sources)) {
                await this._contributions?.restore(projectionId, source, this.eventTypesFor(projectionId, source), this.filterFor(source));
            }
        });
    }

    private eventTypesFor(projectionId: string | undefined, source: string): (readonly EventTypeId[])[] {
        return this.needs().filter(needs => needs.projectionId === projectionId)
            .flatMap(needs => needs.planned.filter(subscription => subscription.sourceEventStore === source))
            .map(subscription => subscription.eventTypes);
    }

    private filterFor(source: string): NamedTag[] {
        const values = Object.hasOwn(this._audiences, source) ? this._audiences[source] : undefined;
        return [...new Set((values ?? []).map(value => value.trim()).filter(Boolean))].map(value => new NamedTag(audienceTagName, value));
    }

    private async verifiedWriter(): Promise<IEventStoreSubscriptions['subscribe']> {
        const writer = await this._subscriptions[prepareFilteredSubscription]?.();
        if (!writer) throw new Error('Cannot verify kernel support for implicit subscription filters.');
        return writer;
    }

    private planSubscription(source: string, needed: Set<string>, existing: EventStoreSubscriptionDefinition | undefined) {
        const namedTags = this.filterFor(source);
        const existingTypes = replaceableEventTypes(source, existing, new Set(namedTags.map(tag => tag.value)));
        return {
            source,
            configureSubscription: (builder: IEventStoreSubscriptionBuilder) => configure(builder, needed, existingTypes),
            namedTags
        };
    }

    private async existing(sources: readonly string[]): Promise<Map<string, EventStoreSubscriptionDefinition>> {
        try {
            return new Map((await this._subscriptions.getAll()).map(definition => [definition.id.value, definition]));
        } catch (error) {
            // Without what the kernel has, a send would replace what other clients need, so nothing is sent.
            if (isNotPermitted(error)) throw new ImplicitSubscriptionCannotBeVerified(sources[0], error);
            throw error;
        }
    }
}

function isNotPermitted(error: unknown): boolean {
    const code = (error as { code?: unknown } | undefined)?.code;
    return code === status.PERMISSION_DENIED || code === status.UNAUTHENTICATED;
}

function replaceableEventTypes(source: string, existing: EventStoreSubscriptionDefinition | undefined, audiences: ReadonlySet<string>): Set<string> {
    if (!existing) return new Set();
    if (existing.sourceEventStore !== source) throw new ImplicitSubscriptionIdentifierInUse(source, existing.sourceEventStore);
    if (hasConstraints(existing)) {
        if (!matchesAudienceFilter(existing, audiences)) throw new ImplicitSubscriptionIsConstrained(source, existing.constraints);
    } else if (audiences.size > 0 && existing.eventTypes.length > 0) {
        throw new ImplicitSubscriptionWouldBeNarrowed(source);
    }
    // A definition without event types forwards none of them, so it adds nothing; it is not a wildcard.
    return new Set(existing.eventTypes.map(type => type.id.value));
}

function hasConstraints(definition: EventStoreSubscriptionDefinition): boolean {
    return definition.isConstrained || Boolean(definition.constraints?.length) || Boolean(definition.namedTags?.length);
}

function matchesAudienceFilter(definition: EventStoreSubscriptionDefinition, audiences: ReadonlySet<string>): boolean {
    const { constraints = [], namedTags = [] } = definition;
    if (constraints.length !== 1 || constraints[0] !== 'namedTags' || audiences.size === 0) return false;
    const missing = new Set(audiences);
    for (const { name, value } of namedTags) {
        if (name !== audienceTagName || !audiences.has(value)) return false;
        missing.delete(value);
    }
    return missing.size === 0;
}

function configure(builder: IEventStoreSubscriptionBuilder, needed: Set<string>, existing: Set<string>): void {
    // With no event types the builder subscribes to every event type this client knows. Adding the existing ones would make
    // that list explicit and lose the fallback, so the fallback is expanded first: the builder's own result before any is added.
    const own = needed.size === 0 && existing.size > 0 ? builder.build().eventTypes.map(type => type.id.value) : [...needed];
    const types = new Set([...own, ...existing]);
    [...types].sort().forEach(type => builder.withEventType(new EventTypeId(type)));
}
