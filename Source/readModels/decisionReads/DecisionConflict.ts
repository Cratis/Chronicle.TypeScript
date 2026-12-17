// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';

/** A read whose key no longer satisfies a decision guard. */
export interface DecisionConflict {
    readonly readModelType: Constructor;
    readonly key: string;
}
