// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kernel reported an unrecognized scoped stream completion error. */
export class UnknownCompleteStreamError extends Error {
    constructor(readonly code: number) {
        super(`The kernel reported an unknown stream completion error '${code}'.`);
        this.name = 'UnknownCompleteStreamError';
    }
}
