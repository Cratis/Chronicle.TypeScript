// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { field, type Constructor } from '@cratis/fundamentals';
import { describe, expect, it, vi } from 'vitest';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import { ChronicleConnection } from '../../../connection/index.js';
import { ChronicleCallFailed, ensureCommandResponse, ensureQuerySuccess } from '../../../connection/callResults.js';
import { jsonSchemaProperty } from '../../../schemas/index.js';
import { EventTypes } from '../../EventTypes.js';
import { eventType } from '../../eventTypeDecorator.js';

// Opt in on a 19.270.0+ kernel; ad hoc integration runs can use older kernels.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = process.env.CHRONICLE_INTEGRATION_DECLARED_DEFAULTS === '1';
const eventTypeId = 'declared-defaults-invoice-issued';

@eventType(eventTypeId, 1)
class OriginalInvoiceIssued {
    @field(String) invoice = '';
    @field(Number) quantity?: number | null;
}

@eventType(eventTypeId, 1)
class InvoiceIssued {
    @field(String) invoice = '';
    @field(Number) @jsonSchemaProperty({ nullable: true }) quantity?: number | null;
    @field(String) @jsonSchemaProperty({ nullable: true }) note?: string | null;
    // Use different initializers so the defaults on an older event must come from the kernel.
    @field(String) @jsonSchemaProperty({ default: 'NOK' }) currency = '';
    @field(Number) @jsonSchemaProperty({ default: 0.1 }) taxRate = 0;
}

@eventType(eventTypeId, 1)
class UnmarkedInvoiceIssued {
    @field(String) invoice = '';
    @field(Number) quantity?: number | null;
    @field(String) note?: string | null;
    @field(String) currency = '';
    @field(Number) taxRate = 0;
}

@eventType(eventTypeId, 1)
class ConflictingInvoiceIssued {
    @field(String) invoice = '';
    @field(Number) @jsonSchemaProperty({ nullable: true }) quantity?: number | null;
    @field(String) @jsonSchemaProperty({ nullable: true }) note?: string | null;
    @field(String) @jsonSchemaProperty({ default: 'USD' }) currency = '';
    @field(Number) @jsonSchemaProperty({ default: 0.1 }) taxRate = 0;
}

function artifactsFor(type: Constructor): IClientArtifactsProvider {
    return {
        eventTypes: [type], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
        projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
}

function clientFor(type: Constructor): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.forShortLivedProcess(connectionString!, {
        discoveryPatterns: [], clientArtifactsProvider: artifactsFor(type)
    }));
}

async function expectConflictingCurrencyRefused(eventStore: string): Promise<void> {
    const probe = new ChronicleConnection({ connectionString: connectionString! });
    try {
        await probe.connect();
        const service = probe.eventTypes;
        const register = vi.spyOn(service, 'registerEventTypes');
        try {
            const eventTypes = new EventTypes(eventStore, probe, artifactsFor(ConflictingInvoiceIssued));
            await expect(eventTypes.register()).rejects.toBeInstanceOf(ChronicleCallFailed);
            expect(register).toHaveBeenCalledTimes(1);
            expect(await register.mock.results[0].value).toMatchObject({
                IsAuthorized: true, ValidationResults: [], ExceptionMessages: expect.arrayContaining([expect.any(String)])
            });

            // Registration exposes exception prose only. Explain the refusal using the same proposal after the write fails.
            const [{ EventStore, Types }] = register.mock.calls[0];
            expect(Types?.[0]?.Generations?.[0]?.PropertyDefaults).toEqual({
                '/properties/currency': '"USD"', '/properties/taxRate': '0.1'
            });
            const { Results } = ensureCommandResponse('check event type registrations',
                await service.checkEventTypeRegistrations({ EventStore, Types }));
            expect(Results).toMatchObject([{
                EventType: eventTypeId, Generation: 1, Accepted: false,
                Classification: 'Breaking', Keyword: 'default', Path: '$/properties/currency'
            }]);
        } finally {
            register.mockRestore();
        }

        const generations = ensureQuerySuccess('read recorded event type generations',
            await service.allEventTypeGenerations({ EventStore: eventStore, EventTypeId: eventTypeId }));
        const invoice = generations.find(generation => generation.Type?.Id === eventTypeId && generation.Type.Generation === 1);
        expect(JSON.parse(invoice!.Schema).properties.currency.default).toBe('NOK');
    } finally {
        probe.disconnect();
    }
}

describe.skipIf(!enabled)('when evolving declared event defaults against a kernel', () => {
    it('should preserve history across omitted, repeated, and refused default proposals', async () => {
        const eventStore = `DeclaredDefaults${randomUUID().replaceAll('-', '')}`;
        const oldSource = randomUUID();
        const newSource = randomUUID();

        const oldClient = clientFor(OriginalInvoiceIssued);
        try {
            const { eventLog } = await oldClient.getEventStore(eventStore);
            expect((await eventLog.append(oldSource, Object.assign(new OriginalInvoiceIssued(), { invoice: 'older', quantity: 3 }))).isSuccess).toBe(true);
        } finally {
            await oldClient.dispose();
        }

        const markedClient = clientFor(InvoiceIssued);
        try {
            const { eventLog, eventTypes } = await markedClient.getEventStore(eventStore);
            const [older] = await eventLog.getForEventSourceIdAndEventTypes(oldSource, [InvoiceIssued]);
            expect(older.content).toMatchObject({ invoice: 'older', quantity: 3, currency: 'NOK', taxRate: 0.1 });
            expect(older.content).not.toHaveProperty('note');

            await eventTypes.register();
            const [afterReRegistration] = await eventLog.getForEventSourceIdAndEventTypes(oldSource, [InvoiceIssued]);
            expect(afterReRegistration.content).toMatchObject({ currency: 'NOK', taxRate: 0.1 });

            expect((await eventLog.append(newSource, Object.assign(new InvoiceIssued(), { invoice: 'newer' }))).isSuccess).toBe(true);
            const [newer] = await eventLog.getForEventSourceIdAndEventTypes(newSource, [InvoiceIssued]);
            // Event-log reads expose the parsed kernel payload, without constructing InvoiceIssued.
            expect([null, undefined]).toContain(newer.content.quantity);
        } finally {
            await markedClient.dispose();
        }

        const unmarkedClient = clientFor(UnmarkedInvoiceIssued);
        try {
            const { eventLog } = await unmarkedClient.getEventStore(eventStore);
            const [older] = await eventLog.getForEventSourceIdAndEventTypes(oldSource, [UnmarkedInvoiceIssued]);
            expect(older.content).toMatchObject({ invoice: 'older', quantity: 3, currency: 'NOK', taxRate: 0.1 });
            expect(older.content).not.toHaveProperty('note');

            await expectConflictingCurrencyRefused(eventStore);
            // Event-log content is the parsed kernel payload, not a deserialized invoice with initializers.
            const [afterRefusal] = await eventLog.getForEventSourceIdAndEventTypes(oldSource, [UnmarkedInvoiceIssued]);
            expect(afterRefusal.content).toStrictEqual(older.content);
        } finally {
            await unmarkedClient.dispose();
        }
    });
});
