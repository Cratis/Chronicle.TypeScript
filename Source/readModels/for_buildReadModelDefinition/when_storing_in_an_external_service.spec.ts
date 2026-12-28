// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ExternalServiceReplay, ReadModelObserverType, RegisterManyRequest } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { eventType } from '../../events/eventTypeDecorator.js';
import { externalServiceSink } from '../../sinks/externalServiceSinkDecorator.js';
import { publishTo } from '../../sinks/publishToDecorator.js';
import { WellKnownSinks } from '../../sinks/WellKnownSinks.js';
import { buildReadModelDefinition } from '../buildReadModelDefinition.js';

function definitionFor(type: Function, sinkTypeId: string = WellKnownSinks.MongoDB) {
    return buildReadModelDefinition({
        identifier: 'customer', schema: '{}', type, sinkTypeId,
        observerType: ReadModelObserverType.Reducer, observerIdentifier: 'customer-reducer'
    });
}

describe('building the definition of a read model stored in an external service', () => {
    class Customer {}
    externalServiceSink('Customers', { upsert: 'Put', remove: 'Delete', read: 'Get', replay: 'disallowed' })(Customer);
    const definition = definitionFor(Customer);

    it('uses the external service sink type, not the default', () => expect(definition.Sink.TypeId).toBe(WellKnownSinks.ExternalService));
    it('carries the sink configuration', () => expect(definition.Sink).toMatchObject({
        ExternalService: { Service: 'Customers', Upsert: 'Put', Remove: 'Delete', Read: 'Get', Replay: ExternalServiceReplay.Disallowed }
    }));
    it('materializes no indexes in Chronicle', () => expect(definition.Indexes).toEqual([]));

    it('uses the default sink for a type without the declaration', () => {
        expect(definitionFor(class Plain {}).Sink.TypeId).toBe(WellKnownSinks.MongoDB);
    });

    it('refuses a passive read model, which has no sink', () => {
        expect(() => definitionFor(Customer, WellKnownSinks.None)).toThrow(/passive/);
    });

    it('refuses combining with event publication', () => {
        class Both {}
        externalServiceSink('Customers', { upsert: 'Put', read: 'Get' })(Both);
        eventType('both-event')(Both);
        publishTo('derived-events')(Both);

        expect(() => definitionFor(Both)).toThrow(/cannot also be published/);
    });

    it('survives the wire', () => {
        const decoded = RegisterManyRequest.decode(RegisterManyRequest.encode(RegisterManyRequest.fromPartial({ Owner: 1, ReadModels: [definition as never] })).finish());

        expect(decoded.ReadModels[0].Sink?.ExternalService).toMatchObject({ Service: 'Customers', Read: 'Get', Replay: ExternalServiceReplay.Disallowed });
    });
});
