// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the collection of a read model cannot be observed. */
export class ReadModelCannotBeObserved extends Error {
    constructor(readonly readModelType: Function, reason: string) {
        super(`Read model '${readModelType.name}' cannot be observed: ${reason}.`);
        this.name = 'ReadModelCannotBeObserved';
    }
}
