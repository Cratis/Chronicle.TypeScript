// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConceptAs } from '@cratis/fundamentals';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { getAudiencePropertyNames, requiresAudience } from './audienceDecorator.js';
import type { EventTagContext } from './EventTagContext.js';
import type { EventTagEnricher } from './EventTagEnricher.js';
import { DeferredEvent } from './DeferredEvent.js';
import { audienceTagName, getAmbientEventTags } from './EventTags.js';
import { getEventTypeFor } from './eventTypeDecorator.js';
import { mergeNamedTags } from './mergeNamedTags.js';
import { MissingAudience } from './MissingAudience.js';
import { NamedTag } from './NamedTag.js';

/**
 * Resolves the named tags of an event bound for a sequence and event source.
 * @remarks
 * A custom resolver always receives the event instance.
 */
export type ResolveEventTags = (sequence: EventSequenceId, source: string, event: object, tags?: readonly NamedTag[]) => NamedTag[];

type ResolveDeferredEventTags = (sequence: EventSequenceId, source: string, event: DeferredEvent, tags?: readonly NamedTag[]) => NamedTag[];

const deferredResolution = Symbol('deferredResolution');
type BuiltInResolver = ResolveEventTags & { readonly [deferredResolution]: ResolveDeferredEventTags };

/** Binds tag resolution to the client and store supplying the event. */
export function createEventTagResolver(eventStoreName: string, enrichers: readonly EventTagEnricher[] = []): ResolveEventTags {
    const resolve = (eventSequenceId: EventSequenceId, eventSourceId: string, type: Function, instance: () => object, audience: () => Iterable<NamedTag>, tags: readonly NamedTag[] = []) => {
        const required = requiresAudience(type);
        const ambient = getAmbientEventTags().filter(tag => tag.name !== audienceTagName || required || eventSequenceId.value === EventSequenceId.outbox.value);
        const context: EventTagContext = {
            eventStoreName, eventSequenceId, eventSourceId, eventType: getEventTypeFor(type), existingTags: Object.freeze([...tags]),
            get event() { return instance(); }
        };
        const resolved = mergeNamedTags(context.existingTags, ambient, audience(), customTags(context, enrichers));
        if (required && !resolved.some(tag => tag.name === audienceTagName)) throw new MissingAudience(type);
        return resolved;
    };
    const resolver: ResolveEventTags = (eventSequenceId, eventSourceId, event, tags) =>
        resolve(eventSequenceId, eventSourceId, event.constructor, () => event, () => audienceTagsOf(event), tags);
    return Object.assign(resolver, {
        [deferredResolution]: (eventSequenceId, eventSourceId, event, tags) =>
            resolve(eventSequenceId, eventSourceId, event.type, () => event.instance, () => event.audience, tags)
    } satisfies Pick<BuiltInResolver, typeof deferredResolution>);
}

/**
 * Resolves the named tags of an event whose instance is created only if needed. The built-in resolver takes audience
 * tags from the event and reads the instance only for tag enrichers; a custom resolver always gets the instance. A failure to
 * create the instance is rethrown even if a reader caught it.
 * @internal
 */
export function resolveDeferredEventTags(resolver: ResolveEventTags, sequence: EventSequenceId, source: string, event: DeferredEvent, tags?: readonly NamedTag[]): NamedTag[] {
    const deferred = (resolver as Partial<BuiltInResolver>)[deferredResolution];
    const resolved = deferred ? deferred(sequence, source, event, tags) : resolver(sequence, source, event.instance, tags);
    event.throwIfFailed();
    return resolved;
}

/** Reads the audience tags from an event's audience properties. */
export function audienceTagsOf(event: object): NamedTag[] {
    return [...audienceProperties(event)];
}

function* audienceProperties(event: object): Iterable<NamedTag> {
    for (const property of getAudiencePropertyNames(event.constructor)) {
        const propertyValue: unknown = Reflect.get(event, property);
        const value: unknown = propertyValue instanceof ConceptAs ? propertyValue.value : propertyValue;
        if (value === undefined || value === null || value === '') continue;
        yield new NamedTag(audienceTagName, String(value));
    }
}

function* customTags(context: EventTagContext, enrichers: readonly EventTagEnricher[]): Iterable<NamedTag> {
    for (const enricher of enrichers) yield* mergeNamedTags(enricher?.getTags(context));
}
