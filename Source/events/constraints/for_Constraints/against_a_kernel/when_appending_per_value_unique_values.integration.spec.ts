// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient } from '../../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../../artifacts/index.js';
import type { IEventStore } from '../../../../IEventStore.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { constraint } from '../../constraint.js';
import type { IConstraint } from '../../IConstraint.js';
import type { IConstraintBuilder } from '../../IConstraintBuilder.js';
import { UniqueConstraintMode } from '../../UniqueConstraintMode.js';

chai.should();

// Runs against a real Chronicle kernel; skipped locally unless the connection string is set (see vitest.integration.config.ts).
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class PerValueVersionRegistered {
    @field(String) versionId = '';
}

@eventType()
class PerValueVersionRemoved {
    @field(String) versionId = '';
}

@eventType()
class PerValueVersionsRemoved {
}

@constraint('UniquePerValueVersionId')
class UniquePerValueVersionId implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.unique(_ => _
            .withMode(UniqueConstraintMode.PerValue)
            .on(PerValueVersionRegistered, e => e.versionId)
            .removedWith(PerValueVersionRemoved, e => e.versionId)
            .removedWith(PerValueVersionsRemoved));
    }
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [PerValueVersionRegistered, PerValueVersionRemoved, PerValueVersionsRemoved],
    readModels: [],
    reactors: [],
    reducers: [],
    seeders: [],
    constraints: [UniquePerValueVersionId],
    projections: [],
    webhooks: [],
    eventTypeMigrations: [],
    globalForHandlers: []
};

const registered = (versionId: string) => Object.assign(new PerValueVersionRegistered(), { versionId });
const removed = (versionId: string) => Object.assign(new PerValueVersionRemoved(), { versionId });

describe.skipIf(!connectionString && !process.env.CI)('when appending per-value unique values against a kernel', () => {
    const storeName = `PerValue${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    let client: ChronicleClient;
    let store: IEventStore;

    beforeAll(async () => {
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts
        }));
        store = await client.getEventStore(storeName);
    });

    afterAll(() => client?.dispose());

    it('keeps an earlier value reserved after the same source claims another', async () => {
        const owner = randomUUID();
        (await store.eventLog.append(owner, registered('kept-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(owner, registered('kept-2'))).isSuccess.should.be.true;
        const rejected = await store.eventLog.append(randomUUID(), registered('kept-1'));
        rejected.isSuccess.should.be.false;
        rejected.constraintViolations[0].constraintId.should.equal('UniquePerValueVersionId');
    });

    it('releases only the value a removal event names', async () => {
        const owner = randomUUID();
        (await store.eventLog.append(owner, registered('named-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(owner, registered('named-2'))).isSuccess.should.be.true;
        (await store.eventLog.append(owner, removed('named-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(randomUUID(), registered('named-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(randomUUID(), registered('named-2'))).isSuccess.should.be.false;
    });

    it('releases every value of the source for a removal event without properties', async () => {
        const owner = randomUUID();
        (await store.eventLog.append(owner, registered('all-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(owner, registered('all-2'))).isSuccess.should.be.true;
        (await store.eventLog.append(owner, new PerValueVersionsRemoved())).isSuccess.should.be.true;
        (await store.eventLog.append(randomUUID(), registered('all-1'))).isSuccess.should.be.true;
        (await store.eventLog.append(randomUUID(), registered('all-2'))).isSuccess.should.be.true;
    });
});
