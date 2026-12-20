// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { setFromTemplate } from '../../modelBound/index.js';
import { compileModelBound } from '../given/compile_model_bound.js';

@eventType('person-named-model-bound-template')
class PersonNamed {
    @field(String) firstName = '';
    @field(String) lastName = '';
}

describe('when compiling model-bound template mappings', () => {
    it('should emit the template with the optional set-once operation', () => {
        class Person {
            @field(String) @setFromTemplate(PersonNamed, '${firstName} ${lastName}') name = '';
            @field(String) @setFromTemplate(PersonNamed, '${firstName} ${lastName}', { setOnce: true }) originalName = '';
        }

        expect(compileModelBound(Person).definition.From[0].Value?.Properties).toEqual({
            name: '`${firstName} ${lastName}`',
            originalName: '$setOnce(`${firstName} ${lastName}`)'
        });
    });
});
