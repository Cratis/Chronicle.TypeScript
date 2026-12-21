// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** An enrollment recorded by the authority, without its one-time code. */
export interface FederationEnrollmentInformation {
    /** The enrollment identifier. */
    readonly id: string;
    /** The opaque subject this enrollment is for. */
    readonly subject: string;
    /** The kernel instance within the subject. */
    readonly instance: string;
    /** When the enrollment was created. */
    readonly createdAt: Date;
    /** When the enrollment expires if not redeemed. */
    readonly expiresAt: Date;
    /** The principal that created the enrollment. */
    readonly createdBy: string;
    /** The state of the enrollment as reported by the authority. */
    readonly status: string;
}
