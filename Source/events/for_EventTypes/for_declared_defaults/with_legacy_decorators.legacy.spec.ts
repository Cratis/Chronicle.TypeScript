// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, type Constructor } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { pii } from '../../../compliance/index.js';
import { jsonSchemaProperty } from '../../../schemas/index.js';
import { eventType } from '../../eventTypeDecorator.js';
import { registrationFor } from './registration.js';

describe('when legacy event declarations have schema options', () => {
    it('should register the options for a typed member', async () => {
        @eventType()
        class Order {
            @field(Boolean) @jsonSchemaProperty({ nullable: true, default: false }) accepted = false;
        }
        const { Schema, Generations } = await registrationFor(Order).send();
        expect(JSON.parse(Schema!).properties.accepted).toEqual({ type: 'boolean', format: '?' });
        expect(Generations[0].PropertyDefaults).toEqual({ '/properties/accepted': 'false' });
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

    it('should keep the member order when the constructor needs its arguments and options are added', async () => {
        const required = async (type: Constructor) => JSON.parse((await registrationFor(type).send()).Schema!).required;
        const parameterTypes = Reflect.metadata('design:paramtypes', [String, String]) as ClassDecorator;
        @eventType('order')
        @parameterTypes
        class Before {
            constructor(name: string, note: string) { this.name = name.trim(); this.note = note; }
            name: string;
            note: string;
        }
        @eventType('order')
        @parameterTypes
        class After {
            constructor(name: string, note: string) { this.name = name.trim(); this.note = note; }
            name: string;
            @jsonSchemaProperty({ nullable: true }) note: string;
        }
        expect(await required(Before)).toEqual(['name', 'note']);
        expect(await required(After)).toEqual(['name', 'note']);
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

    it('should not construct a list item type to look for options', async () => {
        let constructed = 0;
        class Line {
            constructor() {
                constructed++;
                Object.defineProperty(this, 'total', { enumerable: true, get() { throw new Error('no total yet'); } });
            }
            @field(String) unit!: string;
        }
        @eventType()
        class Order {
            @field(Array, { genericArguments: [Line] }) lines: Line[] = [];
        }
        const { Schema } = await registrationFor(Order).send();
        expect(JSON.parse(Schema!).properties.lines).toEqual({ type: 'array', items: { type: 'object' } });
        expect(constructed).toBe(0);
    });

    it('should reject an option on a list item member omitted by the legacy array schema', () => {
        class Line {
            @field(String) @jsonSchemaProperty({ default: 'box' }) unit = 'box';
        }
        expect(() => {
            @eventType()
            class Order {
                @field(Array, { genericArguments: [Line] }) lines: Line[] = [];
            }
            return Order;
        }).toThrow(/Line\.unit/);
    });

    it('should reject an option under nested members of an elided list item, even when its type graph is recursive', () => {
        class Address {
            @field(String) @jsonSchemaProperty({ default: 'Main' }) street = 'Main';
        }
        class Delivery {
            @field(Array, { genericArguments: [Address] }) addresses: Address[] = [];
        }
        class Line {
            @field(Array, { genericArguments: [Line] }) related: Line[] = [];
            @field(Delivery) delivery = new Delivery();
        }
        expect(() => {
            @eventType()
            class Order {
                @field(Array, { genericArguments: [Line] }) lines: Line[] = [];
            }
            return Order;
        }).toThrow(/Address\.street/);
    });
});
