// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConceptAs, derivedType, field, Guid, type Constructor } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { pii } from '../../../compliance/index.js';
import { encrypted } from '../../../confidentiality/index.js';
import { jsonSchemaProperty, type JsonSchemaPropertyOptions } from '../../../schemas/index.js';
import { eventType, getEventTypeJsonSchemaFor } from '../../eventTypeDecorator.js';
import { registrationFor } from './registration.js';

const guid = Guid.parse('4e1142a4-1aff-4204-a117-8f0ab7a8fa00');
const date = new Date('2025-02-01T12:00:00.000Z');
class Quantity extends ConceptAs<number> { static readonly valueType = Number; }

class Address {
    @field(String) @jsonSchemaProperty({ default: 'Main' }) street = 'Main';
}
class DeliveryAddress {
    @field(String) street = 'Main';
    @field(String) unit?: string;
}

@derivedType('delivery-depot')
class DepotAddress extends DeliveryAddress {
    override unit = '2';
}

class Line {
    @field(Quantity) @jsonSchemaProperty({ default: new Quantity(2) }) ['unit/~'] = new Quantity(2);
}

@eventType('order', 1)
class OldOrder {
    @field(String) @jsonSchemaProperty() name = 'initial name';
    @field(String) note = 'initial note';
    @field(String) @jsonSchemaProperty({ nullable: true }) memo: string | null = 'initial memo';
}

@eventType('order', 2)
class Order {
    @field(Number) @jsonSchemaProperty({ nullable: true, default: 0 }) discount?: number | null;
    @field(Guid) @jsonSchemaProperty({ nullable: true, default: guid }) orderId = guid;
    @field(Date) @jsonSchemaProperty({ default: date }) orderedAt = date;
    @field(Address) @jsonSchemaProperty({ default: new Address() }) address = new Address();
    @field(Array, { genericArguments: [Line] }) @jsonSchemaProperty({ default: [new Line()] }) lines = [new Line()];
    @field(String) @pii() @jsonSchemaProperty({ default: 'redacted' }) customer = '';
    @field(String) @encrypted() @jsonSchemaProperty({ default: 'redacted' }) code = '';
}

const cyclic: object[] = [];
cyclic.push(cyclic);

describe('when registering declared event defaults', () => {
    it('should omit default proposals for initialized members without a default option', async () => {
        const { Schema, Generations } = await registrationFor(OldOrder).send();
        const schema = JSON.parse(Schema!);
        expect(schema).toEqual({
            $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'OldOrder', type: 'object',
            properties: { name: { type: 'string' }, note: { type: 'string' }, memo: { type: 'string', format: '?' } },
            required: ['name', 'note', 'memo'], additionalProperties: false
        });
        expect(Object.keys(schema.properties)).toEqual(['name', 'note', 'memo']);
        expect(Generations).toStrictEqual([{ Generation: 1, Schema }]);
    });

    it('should propose the default as it was when it was declared', async () => {
        const tags = ['new'];
        @eventType()
        class Tagged {
            @field(Array, { genericArguments: [String] }) @jsonSchemaProperty({ default: tags }) tags: string[] = [];
        }
        tags.push('changed');
        const { Generations } = await registrationFor(Tagged).send();
        expect(Generations[0].PropertyDefaults).toEqual({ '/properties/tags': '["new"]' });
    });

    it.each([['open', true], ['lost', false]])('should check the default %s against the values the final schema allows', async (value, accepted) => {
        @eventType()
        class Limited {
            @field(String) @jsonSchemaProperty({ default: value }) state = value;
        }
        const { register, send } = registrationFor(Limited);
        getEventTypeJsonSchemaFor(Limited).properties!.state.enum = ['open', 'closed'];
        if (accepted) {
            expect((await send()).Generations[0].PropertyDefaults).toEqual({ '/properties/state': '"open"' });
        } else {
            await expect(send()).rejects.toThrow(/Limited\.state.*declared type/);
            expect(register).not.toHaveBeenCalled();
        }
    });

    it('should keep the member order of a schema when options are added to an existing member', async () => {
        const required = async (type: Constructor) => JSON.parse((await registrationFor(type).send()).Schema!).required;
        @eventType('order')
        class Before {
            @field(String) name = '';
            @field(Number) discount?: number | null;
            @field(String) @pii() customer = '';
        }
        @eventType('order')
        class After {
            @field(String) name = '';
            @field(Number) @jsonSchemaProperty({ nullable: true }) discount?: number | null;
            @field(String) @pii() @jsonSchemaProperty({ default: 'redacted' }) customer = '';
        }
        expect(await required(Before)).toEqual(['customer', 'name', 'discount']);
        expect(await required(After)).toEqual(['customer', 'name', 'discount']);
    });

    it('should send an adjustment made to the public schema after the class was decorated', async () => {
        @eventType()
        class Counted {
            @field(Object) values: object = {};
        }
        const values = { type: 'object', additionalProperties: false, properties: { note: { type: 'string' } } };
        getEventTypeJsonSchemaFor(Counted).properties!.values = values;
        getEventTypeJsonSchemaFor(Counted).properties!.removed = undefined!;

        const { Schema, Generations } = await registrationFor(Counted).send();

        expect(JSON.parse(Schema!).properties).toEqual({ values });
        expect(Generations[0].Schema).toBe(Schema);
    });

    it('should send markers on the wire only and encoded defaults at their generation and schema paths', async () => {
        const { register, send } = registrationFor(OldOrder, Order);
        const { Schema, Generations } = await send();
        const firstRegistration = structuredClone(register.mock.calls[0]);
        const original = getEventTypeJsonSchemaFor(Order);
        expect(JSON.parse(Schema!)).toEqual({
            ...original,
            properties: {
                ...original.properties,
                discount: { type: 'number', format: '?' },
                orderId: { type: 'string', format: 'guid?' }
            }
        });
        expect(original.properties?.discount.format).toBeUndefined();
        expect(original.properties?.orderId.format).toBe('guid');
        expect(Generations[0]).not.toHaveProperty('PropertyDefaults');
        expect(Generations[1]).toEqual({ Generation: 2, Schema, PropertyDefaults: {
            '/properties/discount': '0',
            '/properties/orderId': JSON.stringify(guid.toString()),
            '/properties/orderedAt': '"2025-02-01T12:00:00.000Z"',
            '/properties/address': '{"street":"Main"}',
            '/properties/address/properties/street': '"Main"',
            '/properties/lines': '[{"unit/~":2}]',
            '/properties/lines/items/properties/unit~1~0': '2',
            '/properties/customer': '"redacted"',
            '/properties/code': '"redacted"'
        } });

        await send();
        expect(register.mock.calls[1]).toStrictEqual(firstRegistration);
    });

    it.each([
        ['an omitted member', new DeliveryAddress(), { street: 'Main' }],
        ['a derived type discriminator', new DepotAddress(), { street: 'Main', unit: '2', _derivedTypeId: 'delivery-depot' }]
    ] as const)('should register an object default with %s', async (_name, value, expected) => {
        @eventType()
        class Delivery {
            @field(DeliveryAddress) @jsonSchemaProperty({ default: value }) address = value;
        }
        const { Generations } = await registrationFor(Delivery).send();
        expect(JSON.parse(Generations[0].PropertyDefaults!['/properties/address'])).toEqual(expected);
    });

    it.each([
        ['null', String, null, 'nullable'],
        ['undefined', String, undefined, 'nullable'],
        ['function', String, () => 'secret', 'JSON'],
        ['symbol', String, Symbol('secret'), 'JSON'],
        ['bigint', Number, 1n, 'JSON'],
        ['NaN', Number, NaN, 'JSON'],
        ['infinity', Number, Infinity, 'JSON'],
        ['cycle', Array, cyclic, 'JSON'],
        ['wrong primitive', Number, 'secret', 'declared type'],
        ['wrong Guid', Guid, 'secret', 'declared type'],
        ['wrong Date', Date, 'secret', 'declared type'],
        ['wrong concept', Quantity, 'secret', 'declared type'],
        ['wrong nested object', Address, { street: 1 }, 'declared type'],
        ['unknown nested member', DeliveryAddress, { street: 'Main', surprise: 'secret' }, 'declared type'],
        ['unknown nested member on a derived value', DeliveryAddress, Object.assign(new DepotAddress(), { surprise: 'secret' }), 'declared type'],
        ['wrong list item', Array, ['secret'], 'declared type'],
        ['unresolved type', undefined, 'secret', 'type']
    ] as const)('should reject %s before sending a request', async (_name, type, value, reason) => {
        const memberType = type === Array ? field(Array, { genericArguments: [Number] }) : type ? field(type as Constructor) : undefined;
        @eventType()
        class Invalid {
            @(memberType ?? jsonSchemaProperty())
            @jsonSchemaProperty({ default: value } as JsonSchemaPropertyOptions)
            value: unknown;
        }
        const { register, send } = registrationFor(Invalid);
        await expect(send()).rejects.toThrow(new RegExp(`^(?!.*secret).*Invalid\\.value.*${reason}`));
        expect(register).not.toHaveBeenCalled();
    });
});
