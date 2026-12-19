// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kind of initiator at the head of a caused-by chain. */
export enum InitiatorType {
    unknown = 'unknown',
    user = 'user',
    agent = 'agent',
    system = 'system'
}
