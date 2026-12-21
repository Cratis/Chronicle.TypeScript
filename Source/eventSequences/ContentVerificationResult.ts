// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The outcome of comparing a {@link PreparedEvent} with the event stored at a sequence number. */
export enum ContentVerificationResult {
    /** The stored event has the same content as the prepared event. */
    equal = 'equal',

    /** The stored event has different content than the prepared event. */
    different = 'different',

    /**
     * The kernel could not compare the content, for example because it does not support verification.
     * This is never proof that the event is, or is not, a duplicate.
     */
    unavailable = 'unavailable'
}
