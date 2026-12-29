// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kinds of artifacts registered by the TypeScript client during startup. */
export enum RegistrationArtifactKind {
    EventType = 'eventType',
    Trigger = 'trigger',
    EventSource = 'eventSource',
    ReadModel = 'readModel',
    Constraint = 'constraint',
    Projection = 'projection',
    Reactor = 'reactor',
    Reducer = 'reducer',
    ReadModelReactor = 'readModelReactor',
    Graph = 'graph',
    Webhook = 'webhook',
    Capture = 'capture',
    ExternalSubscription = 'externalSubscription',
    SeedData = 'seedData'
}
