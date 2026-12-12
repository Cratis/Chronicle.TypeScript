// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { BranchInformationResponse } from '@cratis/chronicle.contracts';
import { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { IEventStore } from '../IEventStore.js';
import { BranchId } from './BranchId.js';
import { BranchLease } from './BranchLease.js';
import { BranchName } from './BranchName.js';
import { BranchStatus } from './BranchStatus.js';
import type { IBranch } from './IBranch.js';
import { fromTimeSpan } from './timeSpans.js';

/**
 * The operations a {@link Branch} handle delegates to the branches it belongs to.
 */
export interface BranchOperations {
    renew(name: BranchName, id: BranchId): Promise<IBranch>;
    discard(name: BranchName, id: BranchId): Promise<IBranch>;
    merge(name: BranchName, id: BranchId, events?: Iterable<EventSequenceNumber | bigint | number>): Promise<IBranch>;
    open(namespace: EventStoreNamespaceName, branch: BranchName): Promise<IEventStore>;
}

/**
 * Represents an implementation of {@link IBranch} over what the kernel reported about a branch.
 */
export class Branch implements IBranch {
    readonly name: BranchName;
    readonly id: BranchId;
    readonly origin: string;
    readonly forkPoint: EventSequenceNumber;
    readonly tags: readonly string[];
    readonly lease: BranchLease;
    readonly status: BranchStatus;
    readonly started: Date;
    readonly leaseExpires: Date;
    readonly namespace: EventStoreNamespaceName;

    /**
     * Creates a new {@link Branch}.
     * @param _operations - The {@link BranchOperations} of the branches it belongs to.
     * @param information - What the kernel reported about the branch.
     */
    constructor(private readonly _operations: BranchOperations, information: BranchInformationResponse) {
        this.name = new BranchName(information.Name);
        this.id = new BranchId(information.Id);
        this.origin = information.Origin;
        this.forkPoint = new EventSequenceNumber(BigInt(information.ForkPoint ?? 0n));
        this.tags = [...(information.Tags ?? [])];
        this.lease = new BranchLease(fromTimeSpan(information.LeaseDuration), fromTimeSpan(information.GracePeriod));
        this.status = information.Status as number as BranchStatus;
        this.started = new Date(information.Started?.Value ?? '');
        this.leaseExpires = new Date(information.LeaseExpires?.Value ?? '');
        this.namespace = new EventStoreNamespaceName(information.Namespace);
    }

    /** @inheritdoc */
    renew(): Promise<IBranch> {
        return this._operations.renew(this.name, this.id);
    }

    /** @inheritdoc */
    discard(): Promise<IBranch> {
        return this._operations.discard(this.name, this.id);
    }

    /** @inheritdoc */
    merge(events?: Iterable<EventSequenceNumber | bigint | number>): Promise<IBranch> {
        return this._operations.merge(this.name, this.id, events);
    }

    /** @inheritdoc */
    getEventStore(): Promise<IEventStore> {
        return this._operations.open(this.namespace, this.name);
    }
}
