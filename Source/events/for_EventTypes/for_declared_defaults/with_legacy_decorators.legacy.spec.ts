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
