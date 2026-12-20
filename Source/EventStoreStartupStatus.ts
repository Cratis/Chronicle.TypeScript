// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventStoreStartupState } from './EventStoreStartupState.js';
import type { RegistrationArtifactKind } from './RegistrationArtifactKind.js';

/** A local snapshot, not a check of kernel health or projection catch-up. */
export interface EventStoreStartupStatus {
    readonly state: EventStoreStartupState;
    readonly pendingArtifacts: ReadonlySet<RegistrationArtifactKind>;
    /** UTC time of the last confirmed application or successful definition reply on this connection, if any. */
    readonly lastSuccessfulProjectionInteraction: Date | null;
    /** Age, in milliseconds, of the oldest in-flight projection RPC, if any. */
    readonly oldestOutstandingProjectionCallAge: number | null;
}
