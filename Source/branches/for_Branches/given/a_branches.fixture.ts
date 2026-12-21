// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BranchKind, BranchStatus, TimeSpanScale, type BranchInformationResponse } from '@cratis/chronicle.contracts';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IEventStore } from '../../../IEventStore.js';
import type { BranchName } from '../../BranchName.js';
import { Branches } from '../../Branches.js';

/** A recorded call to the kernel's branches service. */
export interface BranchesCall {
    readonly method: string;
    readonly request: Record<string, unknown>;
}

/** A recorded opening of the event store of a rehearsal or branch. */
export interface OpenedScope {
    readonly namespace: string;
    readonly branch: BranchName | undefined;
}

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [] };

/**
 * Describes a branch the way the kernel reports it.
 * @param overrides - What differs from an active branch of production named Simulation.
 * @returns The branch information.
 */
export function branchInformation(overrides: Partial<BranchInformationResponse> = {}): BranchInformationResponse {
    return {
        Name: 'Simulation',
        Id: 'simulation-1',
        Kind: BranchKind.Branch,
        Origin: 'Main',
        ForkPoint: 42n,
        Tags: ['pricing'],
        LeaseDuration: { value: 4n, scale: TimeSpanScale.HOURS },
        GracePeriod: { value: 1n, scale: TimeSpanScale.DAYS },
        Status: BranchStatus.Active,
        Suffix: 'abcdefghij',
        Started: { Value: '2026-01-01T10:00:00.0000000+00:00' },
        LeaseExpires: { Value: '2026-01-01T14:00:00.0000000+00:00' },
        LastChanged: { Value: '2026-01-01T10:00:00.0000000+00:00' },
        AllowMerge: false,
        Namespace: 'Default~main~abcdefghij',
        ...overrides
    };
}

export class a_branches {
    readonly calls: BranchesCall[] = [];
    readonly opened: OpenedScope[] = [];
    readonly openedStore = {} as IEventStore;
    branch: BranchInformationResponse | undefined = branchInformation();
    open: BranchInformationResponse[] = [];
    discardRehearsal: () => unknown = () => ({
        ...succeeded,
        Response: { ScopedNamespace: 'Default~staging', EventStoreDatabase: '', ReadModelContainers: ['accounts', 'orders'] }
    });
    readonly branches: Branches;

    constructor() {
        const record = (method: string, response: () => unknown) => async (request: Record<string, unknown>) => {
            this.calls.push({ method, request });
            return response();
        };
        const connection = {
            branches: {
                registerRehearsal: record('registerRehearsal', () => succeeded),
                startBranch: record('startBranch', () => succeeded),
                renewBranch: record('renewBranch', () => succeeded),
                discardBranch: record('discardBranch', () => succeeded),
                mergeBranch: record('mergeBranch', () => succeeded),
                mergeRehearsal: record('mergeRehearsal', () => succeeded),
                discardRehearsal: record('discardRehearsal', () => this.discardRehearsal()),
                getBranch: record('getBranch', () => ({ ...succeeded, Data: this.branch })),
                getOpenBranches: record('getOpenBranches', () => ({ ...succeeded, Data: this.open }))
            }
        } as unknown as ChronicleConnection;
        this.branches = new Branches('store', 'Default', connection, async (namespace, branch) => {
            this.opened.push({ namespace, branch });
            return this.openedStore;
        });
    }

    /**
     * Gets the calls made to one method of the kernel's branches service.
     * @param method - The method.
     * @returns The requests sent to it.
     */
    callsTo(method: string): Record<string, unknown>[] {
        return this.calls.filter(call => call.method === method).map(call => call.request);
    }
}
