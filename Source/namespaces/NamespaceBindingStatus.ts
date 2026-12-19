// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The lifecycle status reported by an authorized namespace lookup. */
export enum NamespaceBindingStatus {
    /** The identity is reserved but cannot yet be used. */
    preparing = 0,

    /** The namespace is open and has a current incarnation. */
    open = 1,

    /** Removal is in progress; the namespace has no current incarnation. */
    closing = 2,

    /** Removal completed; a lookup never recreates the namespace. */
    removed = 3,

    /** An authorized operator must reconcile an interrupted lifecycle. */
    recoveryRequired = 4
}
