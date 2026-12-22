// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import type { OccurrenceContext } from '../../OccurrenceContext.js';
import type { OccurrenceDeliveryClient } from '../../OccurrenceDeliveryClient.js';
import type { OccurrenceDeliveryEnvironment } from '../../OccurrenceDeliveryEnvironment.js';
import type { OccurrenceDeliveryScope } from '../../OccurrenceDeliveryScope.js';
import type { a_delivery_kernel } from './a_delivery_kernel.js';

export class OrderPlaced {
    orderId = '';
}

export const scope: OccurrenceDeliveryScope = { applicationScope: false, namespace: 'tenant-a' };

/** The delivery environment of a kernel; the clock follows the fake timers of the spec. */
export function anEnvironment(kernel: a_delivery_kernel, lifecycle = new ConnectionLifecycle()): OccurrenceDeliveryEnvironment {
    return {
        eventStore: 'store',
        client: kernel.connection.occurrences as unknown as OccurrenceDeliveryClient,
        supported: () => kernel.connection.hasKernelCapability('occurrences'),
        lifecycle,
        clock: { now: () => performance.now() }
    };
}

export interface Received {
    readonly trigger: unknown;
    readonly context: OccurrenceContext;
}

/** A handler type that records what it receives and then runs the behaviour. */
export function aHandler(behaviour: (trigger: unknown, context: OccurrenceContext) => Promise<void> | void = () => {}) {
    const received: Received[] = [];
    class Handler {
        handle(trigger: unknown, context: OccurrenceContext): Promise<void> | void {
            received.push({ trigger, context });
            return behaviour(trigger, context);
        }
    }
    return { type: Handler as Constructor, received };
}

/** A handler type that keeps running, ignoring its signal, until the test releases it. */
export function aBlockedHandler(failWith?: Error) {
    const releases: (() => void)[] = [];
    const handler = aHandler(() => new Promise<void>((resolve, reject) => {
        releases.push(() => failWith ? reject(failWith) : resolve());
    }));
    return { ...handler, release: () => releases.splice(0).forEach(release => release()) };
}
