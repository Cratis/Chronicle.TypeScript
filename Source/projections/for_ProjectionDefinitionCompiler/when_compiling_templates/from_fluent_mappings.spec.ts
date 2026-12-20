// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { InvalidEventContextPropertyError } from '../../InvalidEventContextPropertyError.js';
import { ProjectionDefinitionCompiler } from '../../ProjectionDefinitionCompiler.js';

@eventType('person-named')
class PersonNamed {
    firstName = '';
    lastName = '';
}

class Person {
    label = '';
    status = '';
}

const artifacts: IClientArtifactsProvider = {
    readModels: [Person], projections: [], eventTypes: [PersonNamed], globalForHandlers: [], reducers: [],
    reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
};
const compiler = new ProjectionDefinitionCompiler(artifacts, 'test-sink');

describe('when compiling fluent template mappings', () => {
    it('should emit a delimited template for interpolated and literal-only text', () => {
        const { definitions } = compiler.compileFor(Person, builder => builder.from(PersonNamed, from => from
            .set(person => person.label).toTemplate('${ firstName } ${lastName}${" #}"}${$eventContext(sequenceNumber)}')
            .set(person => person.status).toTemplate('Unnamed')));

        expect(definitions[0].From[0].Value?.Properties).toEqual({
            label: '`${firstName} ${lastName}${" #}"}${$eventContext(SequenceNumber)}`',
            status: '`Unnamed${""}`'
        });
    });

    it('should emit derived dates and scalar nested context members', () => {
        const { definitions } = compiler.compileFor(Person, builder => builder.from(PersonNamed, from => from
            .set(person => person.label).toTemplate('${$eventContext(occurred.week)}-${$eventContext(occurred.weekYear())}')
            .set(person => person.status).toTemplate('${$eventContext(eventType.id)}-${$eventContext(causedBy.onBehalfOf.name)}')));

        expect(definitions[0].From[0].Value?.Properties).toEqual({
            label: '`${$eventContext(Occurred.Week)}-${$eventContext(Occurred.WeekYear())}`',
            status: '`${$eventContext(EventType.Id)}-${$eventContext(CausedBy.OnBehalfOf.Name)}`'
        });
    });

    it.each(['eventType', 'tags', 'eventType.unknown', 'eventType.generation.weekYear()', 'occurred.week.year'])(
        'should reject the unreadable or non-scalar template context path %s', path => {
            expect(() => compiler.compileFor(Person, builder => builder.from(PersonNamed, from => from
                .set(person => person.label).toTemplate('${$eventContext(' + path + ')}'))))
                .toThrow(expect.objectContaining({ cause: expect.any(InvalidEventContextPropertyError) }));
        });

    it('should reject a nested interpolation', () => {
        expect(() => compiler.compileFor(Person, builder => builder.from(PersonNamed, from => from
            .set(person => person.label).toTemplate('${${firstName}}')))).toThrow(SyntaxError);
    });
});
