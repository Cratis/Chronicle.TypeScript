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
        .withSecretHeader('X-Api-Key', 'orders-api-key')
        .withSecretHeader('X-Customer-Token', 'customer-{key}-token')
        .withSecretValue('password', 'member-password')
        .selectFromResponse('items')
        .matchResponse('id', '{member}')
        .build();

    it('sends a patch', () => expect(operation.Body).toBe(ExternalServiceOperationBody.Patch));
    it('renames a property', () => expect(operation.BodyMap).toEqual({ display_name: 'DisplayName' }));
    it('omits a property', () => expect(operation.BodyOmit).toEqual(['Id']));
    it('adds fixed values', () => expect(operation.BodyValues).toEqual({ source: 'chronicle' }));
    it('names the stored secrets of headers, allowing a key placeholder', () => expect(operation.HeaderSecrets).toEqual({ 'X-Api-Key': 'orders-api-key', 'X-Customer-Token': 'customer-{key}-token' }));
    it('names the stored secret of a body property', () => expect(operation.BodySecrets).toEqual({ password: 'member-password' }));
    it('sends no secret value, only its name', () => expect(JSON.stringify(operation)).not.toContain('{env:'));
    it('refuses a secret without a name', () => expect(() => new HttpOperationBuilder(ExternalServiceOperationRole.Upsert, 'PUT', '/a/{key}').withSecretHeader('X-Key', ' ')).toThrow(/secret name/));
    it('selects from the response', () => {
        expect(operation.ResponsePath).toBe('items');
        expect(operation.ResponseMatch).toEqual({ id: '{member}' });
    });

    it('sends a merge patch', () => {
        const merge = new HttpOperationBuilder(ExternalServiceOperationRole.Upsert, 'PATCH', '/m/{key}').withMergePatchBody().build();

        expect(merge.Body).toBe(ExternalServiceOperationBody.MergePatch);
    });
});
