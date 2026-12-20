// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Local startup progress for one event store handle. */
export enum EventStoreStartupState {
    NotStarted = 'notStarted',
    Connecting = 'connecting',
    Registering = 'registering',
    Completed = 'completed',
    Failed = 'failed'
}
