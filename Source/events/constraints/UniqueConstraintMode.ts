// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Defines how a unique property constraint retains claimed values. Mirrors the .NET UniqueConstraintMode.
 */
export enum UniqueConstraintMode {
    /** Keep one value per event source; claiming a new value releases the previous one. This is the default. */
    PerEventSource = 0,

    /** Keep every value until a removal event releases it. */
    PerValue = 1
}
