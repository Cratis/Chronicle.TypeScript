// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** @internal Where a worker claims occurrences: the namespace of the store, or the application scope. */
export interface OccurrenceDeliveryScope {
    readonly applicationScope: boolean;
    readonly namespace?: string;
}
