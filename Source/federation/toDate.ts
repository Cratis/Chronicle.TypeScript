// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Reads a federation timestamp, leaving an omitted or empty value absent. */
export function toDate(value?: { readonly Value: string }): Date | undefined {
    return value?.Value ? new Date(value.Value) : undefined;
}
