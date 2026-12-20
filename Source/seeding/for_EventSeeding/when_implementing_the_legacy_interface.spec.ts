// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expectTypeOf, it } from 'vitest';
import type { EventStoreNamespaceName } from '../../EventStoreNamespaceName.js';
import type { IEventSeeding } from '../index.js';

// The v6.92 return types must also use the v6.92 shape to catch new requirements on either builder.
interface LegacyScopeBuilder {
    for<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>): LegacyScopeBuilder;
    forEventSource(eventSourceId: string, events: Iterable<object>): LegacyScopeBuilder;
}

interface LegacyBuilder {
    for<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>): LegacyBuilder;
    forEventSource(eventSourceId: string, events: Iterable<object>): LegacyBuilder;
    forNamespace(namespace: string | EventStoreNamespaceName): LegacyScopeBuilder;
}

interface LegacySeeding extends LegacyBuilder {
    discover(): Promise<void>;
    register(): Promise<void>;
}

const scope: LegacyScopeBuilder = { for: () => scope, forEventSource: () => scope };
const seeding: LegacySeeding = {
    for: () => seeding,
    forEventSource: () => seeding,
    forNamespace: () => scope,
    discover: async () => {},
    register: async () => {}
};

describe('when implementing the v6.92 event seeding interface', () => {
    it('should still satisfy the event seeding contract', () => {
        expectTypeOf(seeding).toExtend<IEventSeeding>();
    });
});
