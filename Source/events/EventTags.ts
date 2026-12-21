// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AsyncLocalStorage } from 'node:async_hooks';
import { NamedTag } from './NamedTag.js';

export const audienceTagName = 'audience';

const ambientTags = new AsyncLocalStorage<readonly NamedTag[]>();

export function getAmbientEventTags(): readonly NamedTag[] {
    return ambientTags.getStore() ?? [];
}

/** Ambient named tags scoped to an action and its asynchronous work. */
export class EventTags {
    /** Runs the action with an additional named tag. Nested scopes retain the outer tags. */
    static run<TResult>(name: string, value: string, action: () => TResult): TResult {
        return ambientTags.run([...getAmbientEventTags(), new NamedTag(name, value)], action);
    }

    /** Runs the action with an audience for outbox events and events that require an audience. */
    static audience<TResult>(value: string, action: () => TResult): TResult {
        return EventTags.run(audienceTagName, value, action);
    }
}
