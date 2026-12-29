// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Represents the supported decorator categories for discoverable artifact types.
 */
export enum DecoratorType {
    /** Event type artifacts discovered through the eventType decorator. */
    EventType = 'eventType',

    /** Read model artifacts discovered through the readModel decorator. */
    ReadModel = 'readModel',

    /** Reactor artifacts discovered through the reactor decorator. */
    Reactor = 'reactor',

    /** Client-managed read-model change reactors. */
    ReadModelReactor = 'readModelReactor',

    /** Reducer artifacts discovered through the reducer decorator. */
    Reducer = 'reducer',

    /** Seeder artifacts discovered through the seeder decorator. */
    Seeder = 'seeder',

    /** Constraint artifacts discovered through the constraint decorator. */
    Constraint = 'constraint',

    /** Declarative projection artifacts discovered through the projection decorator. */
    Projection = 'projection',

    /** Webhook artifacts discovered through the webhook decorator. */
    Webhook = 'webhook',

    /** Capture artifacts discovered through the capture decorator. */
    Capture = 'capture',

    /** Event type migration artifacts discovered through the eventTypeMigration decorator. */
    EventTypeMigration = 'eventTypeMigration',

    /** Global read model variant handler artifacts discovered through the globalFor decorator. */
    GlobalForHandler = 'globalForHandler',

    /** Event source definition artifacts discovered through the eventSource decorator. */
    EventSource = 'eventSource',

    /** Node and edge artifacts of a property graph discovered through the node and edge decorators. */
    GraphElement = 'graphElement',

    /** Fluent graph projection artifacts discovered through the graphProjection decorator. */
    GraphProjection = 'graphProjection',

    /** View artifacts over a property graph discovered through the viewOf decorator. */
    GraphView = 'graphView',

    /** Application trigger contracts. */
    Trigger = 'trigger',

    /** Handlers for occurrence deliveries. */
    OccurrenceHandler = 'occurrenceHandler'
}
