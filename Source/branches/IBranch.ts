// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import type { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { IEventStore } from '../IEventStore.js';
import type { BranchId } from './BranchId.js';
import type { BranchLease } from './BranchLease.js';
import type { BranchName } from './BranchName.js';
import type { BranchStatus } from './BranchStatus.js';

/**
 * Defines a handle to a branch: a copy of production or of a rehearsal, started at runtime, held by a lease.
 *
 * A handle describes the branch as it was when the handle was obtained; {@link IBranch.renew}, {@link IBranch.discard}
 * and {@link IBranch.merge} return a handle describing it afterwards.
 */
export interface IBranch {
    /** The {@link BranchName}: what kind of work the branch holds. */
    readonly name: BranchName;

    /** The {@link BranchId} the application supplied. */
    readonly id: BranchId;

    /** What the branch was started from: `Main` or the name of a rehearsal. */
    readonly origin: string;

    /** The sequence number of the origin's event log tail when the branch was started. */
    readonly forkPoint: EventSequenceNumber;

    /** The tags the branch was given. */
    readonly tags: readonly string[];

    /** The {@link BranchLease}. */
    readonly lease: BranchLease;

    /** The {@link BranchStatus}. */
    readonly status: BranchStatus;

    /** When the branch was started. */
    readonly started: Date;

    /** When the lease runs out. */
    readonly leaseExpires: Date;

    /** The namespace the branch is addressed as. */
    readonly namespace: EventStoreNamespaceName;

    /**
     * Renews the lease, which also makes an expired branch writable again.
     * @returns A handle describing the renewed branch.
     */
    renew(): Promise<IBranch>;

    /**
     * Discards the branch on purpose.
     * @returns A handle describing the discarded branch.
     */
    discard(): Promise<IBranch>;

    /**
     * Merges the branch into its origin, which ends it. An expired branch can still be merged within its grace period.
     *
     * Merging appends the branch's events to its origin with a reference to the event each came from and never changes
     * what the origin already has. It is rejected as a whole when the origin changed an event source after the branch
     * last saw it.
     * @param events - The sequence numbers of the events in the branch's event log to merge; omit to merge every event
     * of every event sequence.
     * @returns A handle describing the merged branch.
     */
    merge(events?: Iterable<EventSequenceNumber | bigint | number>): Promise<IBranch>;

    /**
     * Gets the event store as seen from within the branch: its event log and other event sequences append to the
     * branch, and its read models read the branch's own read models over those of its origin.
     *
     * Only reactors decorated with `@runsInBranch` for the name of the branch run in it.
     * @returns The {@link IEventStore} of the branch.
     */
    getEventStore(): Promise<IEventStore>;
}
