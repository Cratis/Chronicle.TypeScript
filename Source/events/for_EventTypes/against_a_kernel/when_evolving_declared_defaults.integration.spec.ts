// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { field, type Constructor } from '@cratis/fundamentals';
import { describe, expect, it } from 'vitest';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import { jsonSchemaProperty } from '../../../schemas/index.js';
import { eventType } from '../../eventTypeDecorator.js';

// Opt in on a 19.268.0+ kernel; the shared integration lane also runs against older kernels.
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
    // Use a different initializer in both new classes so 'NOK' on an older event must come from the kernel.
    @field(String) @jsonSchemaProperty({ default: 'NOK' }) currency = '';
}

@eventType(eventTypeId, 1)
class UnmarkedInvoiceIssued {
    @field(String) invoice = '';
    @field(Number) quantity?: number | null;
    @field(String) note?: string | null;
    @field(String) currency = '';
}

function clientFor(type: Constructor): ChronicleClient {
    const artifacts: IClientArtifactsProvider = {
        eventTypes: [type], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
        projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
    return new ChronicleClient(ChronicleOptions.forShortLivedProcess(connectionString!, {
        discoveryPatterns: [], clientArtifactsProvider: artifacts
    }));
}

describe.skipIf(!enabled)('when evolving declared event defaults against a kernel', () => {
    it('should preserve history, supply the default, and store an omitted nullable number as null', async () => {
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
            const { eventLog } = await markedClient.getEventStore(eventStore);
            const [older] = await eventLog.getForEventSourceIdAndEventTypes(oldSource, [InvoiceIssued]);
            expect(older.content).toMatchObject({ invoice: 'older', quantity: 3, currency: 'NOK' });
            expect((older.content as InvoiceIssued).note ?? null).toBeNull();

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
            expect(older.content).toMatchObject({ invoice: 'older', quantity: 3, currency: 'NOK' });
        } finally {
            await unmarkedClient.dispose();
        }
    });
});
