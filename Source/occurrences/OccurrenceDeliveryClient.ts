// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrencesClient } from '@cratis/chronicle.contracts';
import type { OccurrencesConnection } from './Occurrences.js';

/** @internal The kernel operations delivery needs. */
export type OccurrenceDeliveryClient = Required<Pick<OccurrencesClient,
    'claimOccurrences' | 'renewOccurrenceLease' | 'completeOccurrence' | 'failOccurrence' | 'observeOccurrences'>>;

/**
 * @internal Gets the delivery operations of a connection.
 * @param connection - The occurrences connection.
 * @returns The operations, or undefined when the connection lacks any of them (a connection older than delivery).
 */
export function deliveryClientOf(connection: OccurrencesConnection): OccurrenceDeliveryClient | undefined {
    const { occurrences } = connection;
    const { claimOccurrences, renewOccurrenceLease, completeOccurrence, failOccurrence, observeOccurrences } = occurrences;
    if (!claimOccurrences || !renewOccurrenceLease || !completeOccurrence || !failOccurrence || !observeOccurrences) return undefined;
    return {
        claimOccurrences: (request, options) => claimOccurrences.call(occurrences, request, options),
        renewOccurrenceLease: (request, options) => renewOccurrenceLease.call(occurrences, request, options),
        completeOccurrence: (request, options) => completeOccurrence.call(occurrences, request, options),
        failOccurrence: (request, options) => failOccurrence.call(occurrences, request, options),
        observeOccurrences: (request, options) => observeOccurrences.call(occurrences, request, options)
    };
}
