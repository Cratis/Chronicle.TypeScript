// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ChronicleServerAddress } from './ChronicleConnectionString.js';

/**
 * Selects one server address from a list of candidates for a connect/reconnect attempt.
 */
export interface ILoadBalancerStrategy {
    /**
     * Selects one address from the given candidates.
     * @param candidates - The addresses to select from. Never empty.
     * @param signal - Aborted when the connection is disconnected or disposed; a strategy that does I/O stops when it is.
     * @returns A promise resolving to the selected address.
     */
    select(candidates: ChronicleServerAddress[], signal?: AbortSignal): Promise<ChronicleServerAddress>;
}
