// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EffectKey } from './EffectKey.js';
import type { EffectOutcome } from './EffectOutcome.js';
import type { LeaseToken } from './LeaseToken.js';

/** The first durable outcome recorded for an occurrence effect. */
export interface EffectReceipt {
    /** The effect, with the lease that wrote the receipt. */
    readonly key: EffectKey;

    /** The recorded outcome. */
    readonly outcome: EffectOutcome;

    /** The recorded plaintext JSON response, or undefined when none was recorded. */
    readonly response?: unknown;

    /** The lease that wrote the receipt. */
    readonly writtenBy: LeaseToken;

    /** When the receipt was recorded. */
    readonly recordedAt: Date;
}
