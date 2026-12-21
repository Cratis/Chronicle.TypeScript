// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Appended } from './Appended.js';
import type { NoEvents } from './NoEvents.js';
import type { Refused } from './Refused.js';

/** The recorded outcome of an occurrence effect. Only a unit of work can record an {@link Appended} outcome. */
export type EffectOutcome = Appended | NoEvents | Refused;
