// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ExternalServiceReplay } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { externalServiceSink } from '../externalServiceSinkDecorator.js';
import { externalServiceSinkFor } from '../externalServiceSinkFor.js';

function declared(service: string, options: Parameters<typeof externalServiceSink>[1]): Function {
    class Customer {}
    externalServiceSink(service, options)(Customer);
    return Customer;
}

describe('resolving the external service sink of a read model', () => {
    it('is undefined for a type without the declaration', () => expect(externalServiceSinkFor(class Plain {})).toBeUndefined());
    it('is undefined without a type', () => expect(externalServiceSinkFor(undefined)).toBeUndefined());

    it('names the service and the operations', () => {
        const sink = externalServiceSinkFor(declared('Customers', { upsert: 'Put', remove: 'Delete', read: 'Get' }));

        expect(sink).toMatchObject({ Service: 'Customers', Upsert: 'Put', Remove: 'Delete', Read: 'Get' });
    });

    it('derives replay from the operations when it is not stated', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G' }))?.Replay).toBe(ExternalServiceReplay.Derived));
    it('derives replay when asked', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', replay: 'derived' }))?.Replay).toBe(ExternalServiceReplay.Derived));
    it('states replay allowed when asked', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', replay: 'allowed' }))?.Replay).toBe(ExternalServiceReplay.Allowed));
    it('disallows replay when asked', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', replay: 'disallowed' }))?.Replay).toBe(ExternalServiceReplay.Disallowed));
    it('has no remove operation when none is named, so removals are refused', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G' }))?.Remove).toBe(''));

    it('refuses a missing read operation', () => {
        expect(() => externalServiceSinkFor(declared('C', { upsert: 'P', read: '' }))).toThrow(/read operation/);
    });

    it('refuses a missing upsert operation', () => {
        expect(() => externalServiceSinkFor(declared('C', { upsert: ' ', read: 'G' }))).toThrow(/upsert operation/);
    });

    it('refuses a missing service', () => {
        expect(() => externalServiceSinkFor(declared('', { upsert: 'P', read: 'G' }))).toThrow(/name the external service/);
    });

    it('has no further services unless some are named', () => expect(externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G' }))?.Then).toEqual([]));

    it('keeps the further services in order', () => {
        const sink = externalServiceSinkFor(declared('Directory', {
            upsert: 'PutUser', read: 'GetUser',
            then: [{ service: 'Mailbox', upsert: 'PutMailbox', read: 'GetMailbox' }, { service: 'Groups', upsert: 'PutMembership', read: 'GetMembership', remove: 'DeleteMembership' }]
        }));

        expect(sink?.Then).toEqual([
            { Service: 'Mailbox', Upsert: 'PutMailbox', Remove: '', Read: 'GetMailbox' },
            { Service: 'Groups', Upsert: 'PutMembership', Remove: 'DeleteMembership', Read: 'GetMembership' }]);
    });

    it('refuses a further service without a read operation', () => {
        expect(() => externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', then: [{ service: 'M', upsert: 'P', read: '' }] }))).toThrow(/read operation/);
    });

    it('refuses a further service without an upsert operation', () => {
        expect(() => externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', then: [{ service: 'M', upsert: '', read: 'G' }] }))).toThrow(/upsert operation/);
    });

    it('refuses a service named more than once', () => {
        expect(() => externalServiceSinkFor(declared('C', { upsert: 'P', read: 'G', then: [{ service: 'C', upsert: 'P', read: 'G' }] }))).toThrow(/more than once/);
    });
});
