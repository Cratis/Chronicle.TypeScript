// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Controls the automatic artifact registration performed when opening an event store. */
export enum RegistrationMode {
    /** Provision the store and register discovered artifacts. */
    Inline = 'inline',
    /** Provision the store and register its event types. */
    EventTypesOnly = 'eventTypesOnly',
    /** Use a store and artifacts provisioned by another process at deployment. */
    AtDeployment = 'atDeployment'
}
