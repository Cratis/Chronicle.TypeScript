// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BranchKind, type BranchInformationResponse, type DiscardRehearsalResponse } from '@cratis/chronicle.contracts';
import type { Guid } from '@cratis/fundamentals';
import { ClientError, Status } from 'nice-grpc-common';
import type { ChronicleConnection } from '../connection/index.js';
import { ensureCommandResponse, ensureCommandSuccess, ensureQuerySuccess } from '../connection/callResults.js';
import { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import type { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { IEventStore } from '../IEventStore.js';
import { Branch, type BranchOperations } from './Branch.js';
import { BranchesNotSupported } from './BranchesNotSupported.js';
import { BranchId } from './BranchId.js';
import { BranchLease } from './BranchLease.js';
import { BranchName } from './BranchName.js';
import { rehearsalNamespace } from './branchNamespaces.js';
import { BranchNotFound } from './BranchNotFound.js';
import type { IBranch } from './IBranch.js';
import type { IBranches, StartBranchOptions } from './IBranches.js';
import { InvalidBranchLease } from './InvalidBranchLease.js';
import { RehearsalDiscardNotSupported } from './RehearsalDiscardNotSupported.js';
import type { RehearsalDiscardResult } from './RehearsalDiscardResult.js';
import { RehearsalName } from './RehearsalName.js';
import type { ScopeOpener } from './ScopeOpener.js';
import { toTimeSpan } from './timeSpans.js';

/** The origin of a branch started from production. */
const mainOrigin = 'Main';

/**
 * Represents an implementation of {@link IBranches} that talks to the kernel.
 */
export class Branches implements IBranches {
    private readonly _operations: BranchOperations = {
        renew: (name, id) => this.renew(name, id),
        discard: (name, id) => this.discard(name, id),
        merge: (name, id, events) => this.merge(name, id, events),
        open: (namespace, branch) => this.open(namespace, branch)
    };

    /**
     * Creates a new {@link Branches}.
     * @param _eventStore - The name of the event store the branches belong to.
     * @param _namespace - The namespace the branches belong to.
     * @param _connection - The {@link ChronicleConnection}.
     * @param _openScope - Opens the event store of a rehearsal or branch; absent when the event store cannot.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection,
        private readonly _openScope?: ScopeOpener
    ) {}

    /** @inheritdoc */
    async registerRehearsal(rehearsal: string | RehearsalName, allowMerge = false): Promise<void> {
        const name = RehearsalName.ensureValid(rehearsal);
        const result = await this._connection.branches.registerRehearsal({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Rehearsal: name.value,
            AllowMerge: allowMerge
        });
        ensureCommandSuccess('register rehearsal', result);
    }

    /** @inheritdoc */
    async discardRehearsal(rehearsal: string | RehearsalName, dryRun = false): Promise<RehearsalDiscardResult> {
        const name = RehearsalName.ensureValid(rehearsal);
        if (dryRun !== true) throw new RehearsalDiscardNotSupported(name.value, true);
        try {
            const result = await this._connection.branches.discardRehearsal({
                EventStore: this._eventStore,
                Namespace: this._namespace,
                Rehearsal: name.value,
                DryRun: true
            });
            return toRehearsalDiscardResult(ensureCommandResponse('discard rehearsal', result));
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new RehearsalDiscardNotSupported(name.value, false);
            throw error;
        }
    }

    /** @inheritdoc */
    async start(name: string | BranchName, id: string | Guid | BranchId, lease: BranchLease, options: StartBranchOptions = {}): Promise<IBranch> {
        if (!lease) throw new InvalidBranchLease(undefined);
        const validLease = new BranchLease(lease.duration, lease.gracePeriod).ensureValid();
        const origin = options.rehearsal === undefined ? mainOrigin : RehearsalName.ensureValid(options.rehearsal).value;
        const branchName = BranchName.from(name);
        const branchId = BranchId.from(id);
        const result = await this._connection.branches.startBranch({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: branchName.value,
            Id: branchId.value,
            Origin: origin,
            Tags: [...(options.tags ?? [])],
            LeaseDuration: toTimeSpan(validLease.duration),
            GracePeriod: toTimeSpan(validLease.gracePeriod)
        });
        ensureCommandSuccess('start branch', result);
        return this.getRequired(branchName, branchId);
    }

    /** @inheritdoc */
    async get(name: string | BranchName, id: string | Guid | BranchId): Promise<IBranch | undefined> {
        const result = await this._connection.branches.getBranch({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: BranchName.from(name).value,
            Id: BranchId.from(id).value
        });
        const branch = ensureQuerySuccess('get branch', result);
        return branch ? new Branch(this._operations, branch) : undefined;
    }

    /** @inheritdoc */
    async getOpen(name: string | BranchName): Promise<IBranch[]> {
        const result = await this._connection.branches.getOpenBranches({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: BranchName.from(name).value
        });
        return (ensureQuerySuccess('get open branches', result) ?? [])
            .filter((branch: BranchInformationResponse) => branch.Kind === BranchKind.Branch)
            .map(branch => new Branch(this._operations, branch));
    }

    /** @inheritdoc */
    async forRehearsal(rehearsal: string | RehearsalName): Promise<IEventStore> {
        return this.openScope(rehearsalNamespace(this._namespace, rehearsal));
    }

    /** @inheritdoc */
    async mergeRehearsal(rehearsal: string | RehearsalName, events?: Iterable<EventSequenceNumber | bigint | number>): Promise<void> {
        const name = RehearsalName.ensureValid(rehearsal);
        const result = await this._connection.branches.mergeRehearsal({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Rehearsal: name.value,
            SequenceNumbers: toSequenceNumbers(events)
        });
        ensureCommandSuccess('merge rehearsal', result);
    }

    private async renew(name: BranchName, id: BranchId): Promise<IBranch> {
        const result = await this._connection.branches.renewBranch({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: name.value,
            Id: id.value
        });
        ensureCommandSuccess('renew branch', result);
        return this.getRequired(name, id);
    }

    private async discard(name: BranchName, id: BranchId): Promise<IBranch> {
        const result = await this._connection.branches.discardBranch({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: name.value,
            Id: id.value
        });
        ensureCommandSuccess('discard branch', result);
        return this.getRequired(name, id);
    }

    private async merge(name: BranchName, id: BranchId, events?: Iterable<EventSequenceNumber | bigint | number>): Promise<IBranch> {
        const result = await this._connection.branches.mergeBranch({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            Name: name.value,
            Id: id.value,
            SequenceNumbers: toSequenceNumbers(events)
        });
        ensureCommandSuccess('merge branch', result);
        return this.getRequired(name, id);
    }

    private open(namespace: EventStoreNamespaceName, branch: BranchName): Promise<IEventStore> {
        return this.openScope(namespace.value, branch);
    }

    private async openScope(namespace: string, branch?: BranchName): Promise<IEventStore> {
        if (!this._openScope) throw new BranchesNotSupported(this._eventStore);
        return this._openScope(namespace, branch);
    }

    private async getRequired(name: BranchName, id: BranchId): Promise<IBranch> {
        const branch = await this.get(name, id);
        if (!branch) throw new BranchNotFound(name, id);
        return branch;
    }
}

function toSequenceNumbers(events: Iterable<EventSequenceNumber | bigint | number> | undefined): bigint[] {
    return [...(events ?? [])].map(event => event instanceof EventSequenceNumber ? event.value : BigInt(event));
}

function toRehearsalDiscardResult(response: DiscardRehearsalResponse): RehearsalDiscardResult {
    return {
        scopedNamespace: response.ScopedNamespace,
        eventStoreDatabase: response.EventStoreDatabase || undefined,
        readModelContainers: [...response.ReadModelContainers]
    };
}
