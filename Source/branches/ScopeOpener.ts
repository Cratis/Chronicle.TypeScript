// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IEventStore } from '../IEventStore.js';
import type { BranchName } from './BranchName.js';

/**
 * Opens the event store as seen from within a rehearsal or branch of an event store.
 * @param namespace - The namespace the rehearsal or branch is addressed as.
 * @param branch - The name of the branch, deciding which reactors run in it; undefined for a rehearsal.
 * @returns The {@link IEventStore} of the rehearsal or branch.
 */
export type ScopeOpener = (namespace: string, branch?: BranchName) => Promise<IEventStore>;
