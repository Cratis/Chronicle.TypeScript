// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationCallOptions } from './FederationCallOptions.js';
import type { FederationDirection } from './FederationDirection.js';
import type { FederationLinkInformation } from './FederationLinkInformation.js';
import type { FederationPolicyEntry } from './FederationPolicyEntry.js';
import type { FederationPolicyInformation } from './FederationPolicyInformation.js';

/**
 * Manages subject policies and reads link status on the connected acceptor kernel.
 * These calls require federation management rights on that kernel. A failed command throws.
 */
export interface IFederationPolicies {
    /**
     * Sets the policy for one direction without changing the other direction.
     * @param subject - The opaque subject to configure.
     * @param entry - The local target or source and allowed public event types.
     * @param options - Optional RPC settings.
     */
    set(subject: string, entry: FederationPolicyEntry, options?: FederationCallOptions): Promise<void>;

    /**
     * Suspends all transfers for the subject without removing the policy.
     * @param subject - The opaque subject to suspend.
     * @param options - Optional RPC settings.
     */
    suspend(subject: string, options?: FederationCallOptions): Promise<void>;

    /**
     * Resumes a suspended policy.
     * @param subject - The opaque subject to resume.
     * @param options - Optional RPC settings.
     */
    resume(subject: string, options?: FederationCallOptions): Promise<void>;

    /**
     * Revokes the subject's policy in both directions.
     * @param subject - The opaque subject to revoke.
     * @param options - Optional RPC settings.
     */
    revoke(subject: string, options?: FederationCallOptions): Promise<void>;

    /**
     * Removes one direction from the subject's policy.
     * @param subject - The opaque subject whose policy to change.
     * @param direction - The direction to remove, as seen by the acceptor.
     * @param options - Optional RPC settings.
     */
    revokeDirection(subject: string, direction: FederationDirection, options?: FederationCallOptions): Promise<void>;

    /**
     * Lists federation policies on the connected acceptor.
     * @param options - Optional RPC settings.
     * @returns The subject policies.
     */
    getPolicies(options?: FederationCallOptions): Promise<FederationPolicyInformation[]>;

    /**
     * Lists federation link status as seen by the connected acceptor.
     * @param options - Optional RPC settings.
     * @returns The subject links.
     */
    getLinks(options?: FederationCallOptions): Promise<FederationLinkInformation[]>;

    /**
     * Gets a subject's link using a case-sensitive match.
     * @param subject - The opaque subject to look up.
     * @param options - Optional RPC settings.
     * @returns The link, or undefined when the subject has no reported link.
     */
    getLink(subject: string, options?: FederationCallOptions): Promise<FederationLinkInformation | undefined>;
}
