// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { ProjectionDefinitionCompiler } from '../../ProjectionDefinitionCompiler.js';

@eventType('person-named-fluent-template')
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

    it('should reject a nested interpolation', () => {
        expect(() => compiler.compileFor(Person, builder => builder.from(PersonNamed, from => from
            .set(person => person.label).toTemplate('${${firstName}}')))).toThrow(SyntaxError);
    });
});
