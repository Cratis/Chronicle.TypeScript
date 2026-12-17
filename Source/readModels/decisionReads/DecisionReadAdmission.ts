// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { DecisionReadRefusalReason } from './DecisionReadRefusalReason.js';

/** Whether a read model can be used for a guarded decision read. */
export interface DecisionReadAdmission {
    readonly isAdmitted: boolean;
    readonly reason?: DecisionReadRefusalReason;
}
