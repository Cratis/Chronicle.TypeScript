// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';

/** Identifies a read that may guard an append to the event log. */
export interface IDecisionRead {
    readonly key: string;
    readonly readModelType: Constructor;
    readonly isProtected: boolean;
    readonly eventStore: string;
    readonly namespace: string;
    readonly eventSequenceId: string;
}
