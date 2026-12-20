// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { maxEventMetadataLocators } from './EventMetadata.js';
import type { EventSequenceNumber } from './EventSequenceNumber.js';
import { TooManyEventLocators } from './TooManyEventLocators.js';

/** Collects distinct locators, bounding the amount read from the iterable even when all values repeat. */
export function collectEventMetadataLocators(sequenceNumbers: Iterable<EventSequenceNumber>): bigint[] {
    const locators = new Set<bigint>();
    let count = 0;
    for (const number of sequenceNumbers) {
        if (++count > maxEventMetadataLocators) throw new TooManyEventLocators();
        locators.add(number.value);
    }
    return [...locators];
}
