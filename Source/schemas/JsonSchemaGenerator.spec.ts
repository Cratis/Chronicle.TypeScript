// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { ConceptAs, field, Guid } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { pii } from '../compliance/pii.js';
import { eventType, getEventTypeJsonSchemaFor } from '../events/eventTypeDecorator.js';
import { JsonSchemaGenerator } from './JsonSchemaGenerator.js';
import { JsonSchema } from './JsonSchema.js';

// Decorators are applied as plain function calls (rather than `@decorator` syntax) so these
// fixtures don't depend on the test runner's decorator-syntax support - they exercise exactly
// the same decorator functions and metadata storage that `@decorator` syntax would invoke.
//
// Apply `pii()` before generating the schema so compliance metadata is available.

function schemaFor(target: Function): JsonSchema {
    return JsonSchemaGenerator.generate(target);
}

describe('JsonSchemaGenerator', () => {
    it('retains the legacy string-concept fallback without emitted type metadata', () => {
        class LegacyCode extends ConceptAs<string> {}
        class LegacyModel {
            code = new LegacyCode('A');
        }
        expect(schemaFor(LegacyModel).properties?.code.type).toBe('string');
    });

    it('preserves Guid and Date-backed legacy concepts with design:type', () => {
        class LegacyId extends ConceptAs<Guid> {}
        class LegacyTime extends ConceptAs<Date> {}
        Reflect.defineMetadata('design:type', Guid, LegacyId.prototype, 'value');
        Reflect.defineMetadata('design:type', Date, LegacyTime.prototype, 'value');
        class LegacyEvent {
            id = new LegacyId(Guid.empty);
            occurred = new LegacyTime(new Date());
        }
        eventType()(LegacyEvent);
        expect(getEventTypeJsonSchemaFor(LegacyEvent).properties).toMatchObject({
            id: { type: 'string', format: 'guid' },
            occurred: { type: 'string', format: 'date-time' }
        });
    });

    describe('when a class is marked @pii() at the class level', () => {
        class PersonProfile {
            name = '';
            email = '';
        }
        pii()(PersonProfile);

        const schema = schemaFor(PersonProfile);

        it('should mark every one of its own properties as PII', () => {
            expect(schema.properties!.name.compliance).toEqual([{ metadataType: 'PII', details: '' }]);
            expect(schema.properties!.email.compliance).toEqual([{ metadataType: 'PII', details: '' }]);
        });
    });

    describe('when only a single property is marked @pii()', () => {
        class Contact {
            name = '';
            ssn = '';
        }
        pii('Social security number')(Contact.prototype, 'ssn');

        const schema = schemaFor(Contact);

        it('should mark the decorated property as PII', () => {
            expect(schema.properties!.ssn.compliance).toEqual([{ metadataType: 'PII', details: 'Social security number' }]);
        });

        it('should leave the other property without compliance metadata', () => {
            expect(schema.properties!.name.compliance).toBeUndefined();
        });
    });

    describe('when a property is typed as a ConceptAs<T> marked @pii()', () => {
        class EmailAddress extends ConceptAs<string> {
            static readonly valueType = String;

            constructor(value: string) {
                super(value);
            }
        }
        pii('Email address')(EmailAddress);

        describe('on a read model', () => {
            class Customer {
                email: EmailAddress = new EmailAddress('');
            }

            const schema = schemaFor(Customer);

            it('should mark the concept-typed property as PII', () => {
                expect(schema.properties!.email.compliance).toEqual([{ metadataType: 'PII', details: 'Email address' }]);
            });

            it('should describe the concept as its underlying primitive type', () => {
                expect(schema.properties!.email.type).toBe('string');
            });
        });

        describe('on an event', () => {
            class CustomerRegistered {
                email: EmailAddress = new EmailAddress('');
            }
            eventType()(CustomerRegistered);

            const schema = getEventTypeJsonSchemaFor(CustomerRegistered);

            it('should mark the concept-typed property as PII', () => {
                expect(schema.properties!.email.compliance).toEqual([{ metadataType: 'PII', details: 'Email address' }]);
            });
        });
    });

    describe('when a property-level @pii() combines with a class-level @pii()', () => {
        class Employee {
            name = '';
            email = '';
        }
        pii()(Employee.prototype, 'name');
        pii('Every field on this record is personal')(Employee);

        const schema = schemaFor(Employee);

        it('should not duplicate the compliance entry on the property carrying both markers', () => {
            expect(schema.properties!.name.compliance).toHaveLength(1);
        });

        it('should keep the property-level details when both sources apply', () => {
            expect(schema.properties!.name.compliance).toEqual([{ metadataType: 'PII', details: '' }]);
        });

        it('should still mark the property that only carries the class-level marker', () => {
            expect(schema.properties!.email.compliance).toEqual([{ metadataType: 'PII', details: 'Every field on this record is personal' }]);
        });
    });

    describe('when a property typed as a nested composite value object is marked @pii()', () => {
        class ContactDetails {
            phone = '';
            fax = '';
        }
        class Vendor {
            contact: ContactDetails = new ContactDetails();
        }
        pii('Vendor contact information')(Vendor.prototype, 'contact');

        const schema = schemaFor(Vendor);

        it('should push the compliance metadata down onto every leaf property', () => {
            expect(schema.properties!.contact.properties!.phone.compliance).toEqual([{ metadataType: 'PII', details: 'Vendor contact information' }]);
            expect(schema.properties!.contact.properties!.fax.compliance).toEqual([{ metadataType: 'PII', details: 'Vendor contact information' }]);
        });

        it('should not leave compliance metadata on the container node itself', () => {
            expect(schema.properties!.contact.compliance).toBeUndefined();
        });
    });

    describe('when an array element is a ConceptAs<T> marked @pii()', () => {
        class RequirementCode extends ConceptAs<string> {
            constructor(value: string) {
                super(value);
            }
        }
        pii('Sensitive requirement code')(RequirementCode);

        class Contract {
            codes: RequirementCode[] = [];
        }
        field(Array, { enumerable: true, genericArguments: [RequirementCode] })(Contract.prototype, 'codes');

        const schema = schemaFor(Contract);

        it('should describe the property as an array', () => {
            expect(schema.properties!.codes.type).toBe('array');
        });

        it('should carry the element concept compliance metadata onto the item schema', () => {
            expect(schema.properties!.codes.items!.compliance).toEqual([{ metadataType: 'PII', details: 'Sensitive requirement code' }]);
        });

        it('should describe the item as the concept underlying primitive type', () => {
            expect(schema.properties!.codes.items!.type).toBe('string');
        });

        it('should not leave coarse compliance metadata on the array container itself', () => {
            expect(schema.properties!.codes.compliance).toBeUndefined();
        });
    });

    describe('when an array element is not a ConceptAs<T>', () => {
        class PlainItem {
            value = '';
        }
        class Basket {
            items: PlainItem[] = [];
        }
        field(Array, { enumerable: true, genericArguments: [PlainItem] })(Basket.prototype, 'items');

        const schema = schemaFor(Basket);

        it('should fall back to an opaque object item schema', () => {
            expect(schema.properties!.items.items).toEqual({ type: 'object' });
        });
    });

    describe('when a nested value object contains a native Map', () => {
        class Pricing {
            prices = new Map<string, number>();
        }
        class Catalog {
            pricing = new Pricing();
        }

        it('should reject the Map property instead of emitting an empty object schema', () => {
            expect(() => schemaFor(Catalog)).toThrow(/Pricing\.prices:.*Map/);
        });
    });

    describe('when a value object contains a native Set', () => {
        class Tagged {
            tags = new Set<string>();
        }
        class Holder {
            tagged = new Tagged();
        }

        it('should reject the Set property instead of emitting an empty object schema', () => {
            expect(() => schemaFor(Holder)).toThrow(/Tagged\.tags:.*Set/);
        });
    });

    describe('when an array element is a native Map in strict mode', () => {
        class Matrix {
            rows: Map<string, number>[] = [];
        }
        field(Array, { enumerable: true, genericArguments: [Map] })(Matrix.prototype, 'rows');

        it('should reject the Map element type', () => {
            expect(() => JsonSchemaGenerator.generate(Matrix, undefined, { requireResolvedTypes: true })).toThrow(/Map/);
        });
    });
});
