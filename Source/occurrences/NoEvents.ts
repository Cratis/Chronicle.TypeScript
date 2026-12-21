// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The outcome of an effect that succeeded without appending events. */
export class NoEvents {
    readonly kind = 'noEvents' as const;
}
