// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { expect } from 'vitest';
import type { EventScenario } from '../EventScenario.js';
import { UnsupportedEventSequenceOperation } from '../UnsupportedEventSequenceOperation.js';

export async function expectRefreshedClaimRejection(
    scenario: EventScenario, append: () => Promise<unknown>, kernel: { success: boolean; next: string }
): Promise<void> {
    expect(kernel.success).toBe(false);
    const history = [...scenario.appendedEvents];
    const results = [...scenario.results];
    await expect(append()).rejects.toBeInstanceOf(UnsupportedEventSequenceOperation);
    expect(scenario.appendedEvents).toEqual(history);
    expect(scenario.results).toEqual(results);
    expect((await scenario.eventSequence.getNextSequenceNumber()).value.toString()).toBe(kernel.next);
}
