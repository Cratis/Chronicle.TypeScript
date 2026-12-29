// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ExternalServiceOperationBody } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { HttpOperationBuilder } from '../HttpOperationBuilder.js';
import { ExternalServiceOperationRole } from '@cratis/chronicle.contracts';

describe('shaping an http operation', () => {
    const operation = new HttpOperationBuilder(ExternalServiceOperationRole.Upsert, 'PATCH', '/groups/{group}/members/{member}')
        .withPatchBody()
        .renameProperty('display_name', 'DisplayName')
        .omitProperty('Id')
        .withValue('source', 'chronicle')
        .withEnvironmentValue('password', 'MEMBER_PASSWORD')
        .selectFromResponse('items')
        .matchResponse('id', '{member}')
        .build();

    it('sends a patch', () => expect(operation.Body).toBe(ExternalServiceOperationBody.Patch));
    it('renames a property', () => expect(operation.BodyMap).toEqual({ display_name: 'DisplayName' }));
    it('omits a property', () => expect(operation.BodyOmit).toEqual(['Id']));
    it('adds values, naming the environment variable of a secret', () => expect(operation.BodyValues).toEqual({ source: 'chronicle', password: '{env:MEMBER_PASSWORD}' }));
    it('selects from the response', () => {
        expect(operation.ResponsePath).toBe('items');
        expect(operation.ResponseMatch).toEqual({ id: '{member}' });
    });

    it('sends a merge patch', () => {
        const merge = new HttpOperationBuilder(ExternalServiceOperationRole.Upsert, 'PATCH', '/m/{key}').withMergePatchBody().build();

        expect(merge.Body).toBe(ExternalServiceOperationBody.MergePatch);
    });
});
