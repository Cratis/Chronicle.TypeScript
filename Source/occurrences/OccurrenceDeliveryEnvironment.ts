// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import type { OccurrenceDeliveryClient } from './OccurrenceDeliveryClient.js';

/** @internal A monotonic clock in milliseconds; it must not follow adjustments of the wall clock. */
export interface OccurrenceClock {
    now(): number;
}

/** @internal What delivery needs from the event store and its connection. */
export interface OccurrenceDeliveryEnvironment {
    readonly eventStore: string;
    readonly client: OccurrenceDeliveryClient;
    /** Whether the kernel advertises occurrences. */
    supported(): Promise<boolean>;
    readonly lifecycle: Pick<ConnectionLifecycle, 'connectionId'>;
    readonly clock: OccurrenceClock;
    readonly logger?: IChronicleLogger;
}
