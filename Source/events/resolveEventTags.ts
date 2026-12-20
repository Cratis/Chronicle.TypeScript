// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConceptAs } from '@cratis/fundamentals';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { getAudiencePropertyNames, requiresAudience } from './audienceDecorator.js';
import type { EventTagContext } from './EventTagContext.js';
import type { EventTagEnricher } from './EventTagEnricher.js';
import { audienceTagName, getAmbientEventTags } from './EventTags.js';
import { getEventTypeFor } from './eventTypeDecorator.js';
import { mergeNamedTags } from './mergeNamedTags.js';
import { MissingAudience } from './MissingAudience.js';
import { NamedTag } from './NamedTag.js';

export type ResolveEventTags = (sequence: EventSequenceId, source: string, event: object, tags?: readonly NamedTag[]) => NamedTag[];

/** Binds tag resolution to the client and store supplying the event. */
export function createEventTagResolver(eventStoreName: string, enrichers: readonly EventTagEnricher[] = []): ResolveEventTags {
    return (eventSequenceId, eventSourceId, event, tags = []) => {
        const type = event.constructor;
        const required = requiresAudience(type);
        const ambient = getAmbientEventTags().filter(tag => tag.name !== audienceTagName || required || eventSequenceId.value === EventSequenceId.outbox.value);
        const context: EventTagContext = {
            eventStoreName, eventSequenceId, eventSourceId, event, eventType: getEventTypeFor(type), existingTags: Object.freeze([...tags])
        };
        const resolved = mergeNamedTags(context.existingTags, ambient, audienceProperties(event), customTags(context, enrichers));
        if (required && !resolved.some(tag => tag.name === audienceTagName)) throw new MissingAudience(type);
        return resolved;
    };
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
