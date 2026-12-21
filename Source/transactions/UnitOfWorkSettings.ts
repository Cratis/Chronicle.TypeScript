// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ResolveEventTags } from '../events/resolveEventTags.js';
import type { ConcurrencyScopeStrategy } from '../eventSequences/ConcurrencyScopeStrategy.js';

/** What a unit of work needs from its event store to check a commit before it sends anything. */
export interface UnitOfWorkSettings {
    /** Resolves named tags while the event is enrolled in the unit of work. */
    readonly resolveEventTags?: ResolveEventTags;

    /** The concurrency scope strategy of the event store; derived guards are planned only for the optimistic one. */
    readonly concurrencyScopeStrategy?: ConcurrencyScopeStrategy;

    /** Whether the connected kernel advertises a capability, such as appending with schedules. */
    readonly hasKernelCapability?: (capability: string) => Promise<boolean>;
}
