// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventScenarioOptions } from './EventScenarioOptions.js';

/**
 * Options for an {@link EventStoreForTesting}: the same artifact, constraint, clock and correlation choices as an
 * event scenario. Every event sequence is reached through the store, so there is no sequence option.
 */
export type EventStoreForTestingOptions = Omit<EventScenarioOptions, 'eventSequenceId'>;
