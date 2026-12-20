// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { InvalidEventContextPropertyError } from '../../InvalidEventContextPropertyError.js';
import { setFromTemplate } from '../../modelBound/index.js';
import { compileModelBound } from '../given/compile_model_bound.js';

@eventType('person-named')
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

    it('should emit derived dates and scalar nested context members', () => {
        class Person {
            @field(String) @setFromTemplate(PersonNamed, '${$eventContext(Occurred.Week())}-${$eventContext(Occurred.WeekYear)}') week = '';
            @field(String) @setFromTemplate(PersonNamed, '${$eventContext(eventType.generation)}') generation = '';
        }

        expect(compileModelBound(Person).definition.From[0].Value?.Properties).toEqual({
            week: '`${$eventContext(Occurred.Week())}-${$eventContext(Occurred.WeekYear)}`',
            generation: '`${$eventContext(EventType.Generation)}`'
        });
    });

    it.each(['causedBy', 'causedBy.onBehalfOf', 'tags.value', 'occurred.isoWeek()'])(
        'should reject the unreadable or non-scalar template context path %s', path => {
            class Person {
                @field(String) @setFromTemplate(PersonNamed, '${$eventContext(' + path + ')}') name = '';
            }

            expect(() => compileModelBound(Person))
                .toThrow(expect.objectContaining({ cause: expect.any(InvalidEventContextPropertyError) }));
        });
});
