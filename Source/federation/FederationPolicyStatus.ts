// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The state of a subject's federation policy. */
export enum FederationPolicyStatus {
    /** The policy is in effect. */
    Active = 0,

    /** The policy is paused and can be resumed. */
    Suspended = 1,

    /** The policy has been permanently revoked. */
    Revoked = 2
}
