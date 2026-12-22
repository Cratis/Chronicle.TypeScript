// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as kernel from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc';
import { beforeEach, chai, describe, it } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import type { IEventTypes } from '../../events/index.js';
import { EventStoreSubscriptionsReadinessMessage, WaitForEventStoreSubscriptionsMessage, type WaitForEventStoreSubscriptions } from '../contracts.js';
import { EventStoreSubscriptionId } from '../EventStoreSubscriptionId.js';
import { EventStoreSubscriptionReadiness } from '../EventStoreSubscriptionReadiness.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';

chai.should();

// The kernel side reads and answers with the generated contracts, so the request and answer cross the wire.
function subscriptionsAnswering(answer: () => Promise<kernel.EventStoreSubscriptionsReadiness>) {
    const received: kernel.WaitForEventStoreSubscriptions[] = [];
    const waitUntilReady = async (request: WaitForEventStoreSubscriptions) => {
        received.push(kernel.WaitForEventStoreSubscriptions.decode(WaitForEventStoreSubscriptionsMessage.encode(WaitForEventStoreSubscriptionsMessage.fromPartial(request)).finish()));
        return EventStoreSubscriptionsReadinessMessage.decode(kernel.EventStoreSubscriptionsReadiness.encode(await answer()).finish());
    };
    const connection = { eventStoreSubscriptions: { waitUntilReady }, logger: undefined } as unknown as ChronicleConnection;
    return { subscriptions: new EventStoreSubscriptions({} as IEventTypes, 'target-store', connection), received };
}

describe('when waiting until a subscription is ready', () => {
    let readiness: EventStoreSubscriptionReadiness;
    let received: kernel.WaitForEventStoreSubscriptions[];

    beforeEach(async () => {
        const context = subscriptionsAnswering(async () => ({ NotReady: ['someone-else'] }));
        received = context.received;
        readiness = await context.subscriptions.waitUntilReady(new EventStoreSubscriptionId('orders'), 5_000);
    });

    it('should ask the kernel about the subscription within the timeout', () => received.should.deep.equal([{
        TargetEventStore: 'target-store', SubscriptionIds: ['orders'], TimeoutMilliseconds: 5_000
    }]));
    it('should report it ready', () => readiness.should.equal(EventStoreSubscriptionReadiness.Ready));
});

describe('when waiting until a subscription is ready and it is not', () => {
    let readiness: EventStoreSubscriptionReadiness;

    beforeEach(async () => {
        readiness = await subscriptionsAnswering(async () => ({ NotReady: ['orders'] })).subscriptions.waitUntilReady('orders', 0);
    });

    it('should report it not ready', () => readiness.should.equal(EventStoreSubscriptionReadiness.NotReady));
});

describe('when waiting until a subscription is ready on a kernel that predates the check', () => {
    let readiness: EventStoreSubscriptionReadiness;

    beforeEach(async () => {
        readiness = await subscriptionsAnswering(async () => {
            throw new ClientError('/EventStoreSubscriptions/WaitUntilReady', Status.UNIMPLEMENTED, 'unimplemented');
        }).subscriptions.waitUntilReady('orders', 5_000);
    });

    it('should report the readiness as unknown', () => readiness.should.equal(EventStoreSubscriptionReadiness.Unknown));
});
