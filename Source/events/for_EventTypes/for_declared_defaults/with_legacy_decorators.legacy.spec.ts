// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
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
});
