// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid, JsonSerializer } from '@cratis/fundamentals';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { getTagsFor } from '../events/tagDecorator.js';
import { mergeTags } from '../events/mergeTags.js';
import { mergeNamedTags } from '../events/mergeNamedTags.js';
import { identityProvider } from '../identity/index.js';
import { causationManager, CausationType } from '../auditing/index.js';
import { correlationIdManager } from '../correlation/index.js';
import { resolveEventSubject } from '../compliance/resolveEventSubject.js';
import type { AppendOptions } from './AppendOptions.js';
import type { PreparedEvent } from './PreparedEvent.js';
import { skipSubclassMemberCheck } from './subclassMemberWarning.js';

/** The correlation id of the current execution context. */
export function currentCorrelationId() {
    return Guid.as(correlationIdManager.current.value);
}

/**
 * The production client and in-process scenario share the single-append serialization boundary.
 * A prepared event supplies its captured type, content, subject and static tags instead of serializing again.
 */
export function prepareSingleAppend(source: { readonly event: object; readonly prepared?: PreparedEvent }, options?: AppendOptions,
    checkSubclassMembers = skipSubclassMemberCheck) {
    const { prepared } = source;
    const eventConstructor = prepared ? undefined : source.event.constructor;
    const eventType = prepared ? prepared.eventType : getEventTypeFor(eventConstructor!);
    const correlationId = options?.correlationId === undefined
        ? currentCorrelationId()
        : Guid.as(options.correlationId);
    const subject = options?.subject ?? (prepared ? prepared.subject : resolveEventSubject(source.event));
    const content = prepared ? prepared.content : JsonSerializer.serialize(source.event);
    const tags = mergeTags(prepared ? prepared.tags : getTagsFor(source.event.constructor as Function), options?.tags);
    const namedTags = mergeNamedTags(options?.namedTags);
    const causationChain = causationManager.run(CausationType.appendEvent, { eventType: eventType.id.value },
        () => causationManager.getCurrentChain());
    const identity = identityProvider.getCurrent();
    // Reading a prepared source's event rehydrates it; its members were already checked by prepare().
    if (eventConstructor) checkSubclassMembers(source.event, eventConstructor);
    return { eventType, correlationId, content, tags, namedTags, causationChain, identity, subject };
}
