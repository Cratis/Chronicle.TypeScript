// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Describes whether this attempt recorded an effect receipt or another attempt already had. */
export enum EffectReceiptStatus {
    /** This attempt recorded the receipt. */
    recorded = 0,

    /** Another attempt recorded the receipt first; its outcome and response win. */
    alreadyRecorded = 1
}
