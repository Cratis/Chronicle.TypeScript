// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Guid } from '@cratis/fundamentals';
import type { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import type { IEventStore } from '../IEventStore.js';
import type { BranchId } from './BranchId.js';
import type { BranchLease } from './BranchLease.js';
import type { BranchName } from './BranchName.js';
import type { IBranch } from './IBranch.js';
import type { RehearsalDiscardResult } from './RehearsalDiscardResult.js';
import type { RehearsalName } from './RehearsalName.js';

/**
 * Options for starting a branch.
 */
export interface StartBranchOptions {
    /** The rehearsal to start the branch from; omit to start it from production. */
    readonly rehearsal?: string | RehearsalName;

    /** Tags to give the branch. */
    readonly tags?: Iterable<string>;
}

/**
 * Defines the rehearsals and branches of the namespace an event store is connected to.
 */
export interface IBranches {
    /**
     * Registers a rehearsal the application declared, with its merge setting.
     * @param rehearsal - The {@link RehearsalName}.
     * @param allowMerge - Whether the rehearsal may be merged into production; off unless the application opts in.
     * @throws {@link InvalidRehearsalName} when the name is not a valid rehearsal name.
     */
    registerRehearsal(rehearsal: string | RehearsalName, allowMerge?: boolean): Promise<void>;

    /**
     * Previews what discarding a rehearsal would remove. Only the dry run is available: a destructive discard is not
     * available yet and is refused without reaching the kernel. Optional so that existing implementations keep
     * compiling; the client's own implementation always provides it.
     * @param rehearsal - The {@link RehearsalName}.
     * @param dryRun - Pass true to preview the discard targets; anything else is refused.
     * @returns The {@link RehearsalDiscardResult} describing the discard targets.
     * @throws {@link InvalidRehearsalName} when the name is not a valid rehearsal name.
     * @throws {@link RehearsalDiscardNotSupported} when `dryRun` is not true, or the kernel cannot preview a discard.
     */
    discardRehearsal?(rehearsal: string | RehearsalName, dryRun?: boolean): Promise<RehearsalDiscardResult>;

    /**
     * Starts a branch of production or, with {@link StartBranchOptions.rehearsal}, of a rehearsal.
     * @param name - The {@link BranchName}: what kind of work the branch holds.
     * @param id - The {@link BranchId} to get the branch back by later.
     * @param lease - The required {@link BranchLease}; there is no default.
     * @param options - Optional {@link StartBranchOptions}.
     * @returns The started {@link IBranch}.
     * @throws {@link InvalidBranchLease} when there is no lease or it is not usable.
     * @throws {@link InvalidRehearsalName} when the rehearsal name is not valid.
     */
    start(name: string | BranchName, id: string | Guid | BranchId, lease: BranchLease, options?: StartBranchOptions): Promise<IBranch>;

    /**
     * Gets a branch by its name and identifier.
     * @param name - The {@link BranchName}.
     * @param id - The {@link BranchId}.
     * @returns The {@link IBranch}, or undefined if there is none.
     */
    get(name: string | BranchName, id: string | Guid | BranchId): Promise<IBranch | undefined>;

    /**
     * Gets the open branches with a name.
     * @param name - The {@link BranchName}.
     * @returns The branches with the name that are active, expiring or expired.
     */
    getOpen(name: string | BranchName): Promise<IBranch[]>;

    /**
     * Gets the event store as seen from within a rehearsal: appends go to the rehearsal and read models read the
     * rehearsal over production. The first append registers the rehearsal when the application has not registered it.
     * @param rehearsal - The {@link RehearsalName}.
     * @returns The {@link IEventStore} of the rehearsal.
     * @throws {@link InvalidRehearsalName} when the name is not a valid rehearsal name.
     */
    forRehearsal(rehearsal: string | RehearsalName): Promise<IEventStore>;

    /**
     * Merges a rehearsal into production, which deletes the rehearsal. Only a rehearsal registered to allow merging
     * can be merged; its next use starts it again, fresh and empty.
     *
     * Merging appends the rehearsal's events to production with a reference to the event each came from and never
     * changes what production already has. It is rejected as a whole when production changed an event source after
     * the rehearsal last saw it.
     * @param rehearsal - The {@link RehearsalName}.
     * @param events - The sequence numbers of the events in the rehearsal's event log to merge; omit to merge every
     * event of every event sequence.
     */
    mergeRehearsal(rehearsal: string | RehearsalName, events?: Iterable<EventSequenceNumber | bigint | number>): Promise<void>;
}
