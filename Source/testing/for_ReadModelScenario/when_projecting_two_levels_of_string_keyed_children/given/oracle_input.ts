// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer } from '@cratis/fundamentals';
import { getEventTypeMetadata } from '../../../../events/eventTypeDecorator.js';
import { compile, history } from './compiled_projection.js';

/** The exact public compiler inputs, with only the oracle's existing registration metadata conversions. */
export function oracleInput() {
    const compiled = compile();
    const definition = compiled.definitions[0];
    const { LastUpdated: compilerLastUpdated, ...wire } = definition;
    const wireDefinition: unknown = JSON.parse(JSON.stringify({
        ...wire, NoAutoMapProperties: Object.hasOwn(wire, 'NoAutoMapProperties') ? wire.NoAutoMapProperties : []
    }));
    const readModel = { schema: JSON.parse(compiled.readModels[0].Schema) as unknown };
    const eventSchemas = [...compiled.eventSchemas.get(definition)!.values()].map(({ eventType, schema }) => {
        if (eventType.Tombstone !== false) throw new Error('Expected a non-tombstone compiler event schema.');
        const { Tombstone: _falseFlag, ...header } = eventType;
        return { eventType: header, schema };
    });
    const events = history().map(({ source, event }, index) => {
        const type = getEventTypeMetadata(event.constructor)!.eventType;
        return {
            context: {
                eventType: { Id: type.id.value, Generation: type.generation.value }, eventSourceId: source,
                sequenceNumber: String(index), occurred: '2025-01-01T00:00:00Z'
            },
            content: JSON.parse(JsonSerializer.serialize(event)) as unknown
        };
    });
    return { compilerLastUpdated: compilerLastUpdated as unknown, wireDefinition, readModel, eventSchemas, events };
}
