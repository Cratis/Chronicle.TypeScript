// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationPolicyEntry } from './FederationPolicyEntry.js';
import type { FederationPolicyStatus } from './FederationPolicyStatus.js';

/** A subject's federation policy as reported by the accepting kernel. */
export interface FederationPolicyInformation {
    /** The subject the policy governs. */
    readonly subject: string;
    /** The current state of the policy. */
    readonly status: FederationPolicyStatus;
    /** The allowed transfers, one entry per configured direction. */
    readonly entries: readonly FederationPolicyEntry[];
    /** The principal that last changed the policy. */
    readonly changedBy: string;
}
