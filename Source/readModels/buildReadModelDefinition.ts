// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ReadModelObserverType } from '@cratis/chronicle.contracts';
import { Constructor, Guid } from '@cratis/fundamentals';
import { toContractsGuid } from '../connection/Guid.js';
import { getEventTypeSchemaRegistration } from '../events/eventTypeDecorator.js';
import { rejectReadModelEventOptions } from '../schemas/eventSchemaDeclarations.js';
import { externalServiceSinkFor } from '../sinks/externalServiceSinkFor.js';
import { eventPublicationSinkFor } from '../sinks/eventPublicationSinkFor.js';
import { WellKnownSinks } from '../sinks/WellKnownSinks.js';
import { getIndexesForType } from './indexDecorator.js';
import type { ReadModelNamingPolicy } from './ReadModelNamingPolicy.js';

interface ReadModelDefinitionOptions {
    identifier: string;
    schema: string;
    type?: Function;
    sinkTypeId: string;
    observerType: ReadModelObserverType;
    observerIdentifier: string;
    /** The store hosting the projection or reducer, if known. */
    eventStore?: string;
    /** Chooses the container name. Absent means the container is named by the identifier. */
    namingPolicy?: ReadModelNamingPolicy;
}

/** Builds the registration payload shared by projections, reducers, and direct read-model registration. */
export function buildReadModelDefinition(options: ReadModelDefinitionOptions) {
    const eventPublication = eventPublicationSinkFor(options.type, options.eventStore);
    const externalService = externalServiceSinkFor(options.type);
    if (externalService && eventPublication) {
        throw new Error(`'${options.type?.name}' is stored in an external service and cannot also be published to an event sequence with @publishTo.`);
    }
    if (externalService && options.sinkTypeId === WellKnownSinks.None) {
        throw new Error(`'${options.type?.name}' is passive and cannot be stored in an external service: a passive read model has no sink.`);
    }
    if (!eventPublication && options.type) rejectReadModelEventOptions(options.type);
    return {
        Type: {
            Identifier: options.identifier,
            Generation: 1
        },
        ContainerName: options.namingPolicy ? options.namingPolicy(options.identifier, options.type as Constructor | undefined) : options.identifier,
        DisplayName: options.identifier,
        Sink: {
            ConfigurationId: toContractsGuid(Guid.empty),
            ...(eventPublication
                ? { TypeId: WellKnownSinks.EventSequence, EventSequence: eventPublication }
                : externalService
                    ? { TypeId: WellKnownSinks.ExternalService, ExternalService: externalService }
                    : { TypeId: options.sinkTypeId })
        },
        Schema: eventPublication && options.type ? getEventTypeSchemaRegistration(options.type).schema : options.schema,
        Indexes: !eventPublication && options.type ? getIndexesForType(options.type) : [],
        ObserverType: options.observerType,
        ObserverIdentifier: options.observerIdentifier,
        Owner: 1,
        Source: 1
    };
}
