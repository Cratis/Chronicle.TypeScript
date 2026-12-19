// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the connected Chronicle kernel cannot wait for projections to catch up. */
export class KernelDoesNotSupportCaughtUpWait extends Error {
    constructor(options?: { cause?: unknown }) {
        super('The connected Chronicle kernel does not support waiting for projections to catch up. Upgrade the kernel to use waitTillCaughtUp.', options);
        this.name = 'KernelDoesNotSupportCaughtUpWait';
    }
}
