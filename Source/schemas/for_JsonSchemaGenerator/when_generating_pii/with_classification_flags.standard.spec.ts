// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { getPIIMetadata, pii, SpecialCategory } from '../../../compliance/index.js';
import { JsonSchemaGenerator } from '../../JsonSchemaGenerator.js';

describe('when generating compliance metadata for PII', () => {
    it('should retain classification in process without changing the schema metadata', () => {
        class Record {
            @field(String) @pii({ details: 'Case notes', specialCategory: SpecialCategory.Health, criminal: true }) notes = '';
            @field(String) @pii('Case notes') legacy = '';
            @field(String) @pii() plain = '';
        }

        const schema = JsonSchemaGenerator.generate(Record);
        expect(schema.properties?.notes.compliance).toEqual([{ metadataType: 'PII', details: 'Case notes' }]);
        expect(schema.properties?.legacy.compliance).toEqual(schema.properties?.notes.compliance);
        expect(schema.properties?.plain.compliance).toEqual([{ metadataType: 'PII', details: '' }]);
        expect(getPIIMetadata(Record.prototype, 'notes')).toMatchObject({ specialCategory: 7, criminal: true });
    });
});
