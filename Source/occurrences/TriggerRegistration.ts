// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { TriggerRegistration } from '@cratis/chronicle.contracts';
import { requireTrigger } from './occurrenceRequests.js';
import { getTriggerMetadata } from './trigger.js';
import { TriggerNotValid } from './TriggerNotValid.js';

/** @internal Prepares a discovered trigger contract for registration. */
export function prepareTriggerRegistration(type: Function): TriggerRegistration {
    const metadata = getTriggerMetadata(type);
    if (!metadata) throw new TriggerNotValid(`Trigger '${type.name}' has no trigger declaration.`);
    requireTrigger(metadata.id);
    if (metadata.id === 'startup' || metadata.id === 'shutdown') {
        throw new TriggerNotValid(`Trigger '${metadata.id}' is reserved for lifecycle occurrences.`);
    }
    return { Id: metadata.id, Name: type.name, Schema: JSON.stringify(metadata.schema) };
}
