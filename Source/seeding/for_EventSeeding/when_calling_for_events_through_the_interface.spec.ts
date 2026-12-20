// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expectTypeOf, it } from 'vitest';
import type { EventForEventSourceId } from '../../eventSequences/EventForEventSourceId.js';
import type { IEventSeedingBuilder } from '../IEventSeedingBuilder.js';

// Seeders receive the builder through its interface; forEvents has been callable on it since v6.93.
// Compiled under --strict by test:standard-types, so an optional forEvents would fail here (TS2722).
function seed(builder: IEventSeedingBuilder, events: EventForEventSourceId[]) {
    return [builder.forEvents(events), builder.forNamespace('tenant-a').forEvents(events)] as const;
}

describe('when calling forEvents through the event seeding interfaces', () => {
    it('should be callable without an undefined check', () => {
        expectTypeOf(seed).toBeFunction();
    });
});
