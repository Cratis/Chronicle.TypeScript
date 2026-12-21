// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the connected kernel has not advertised occurrence support. No occurrence operation was sent. */
export class OccurrencesNotSupported extends Error {
    constructor() {
        super('The connected kernel has not advertised occurrence support. No occurrence operation was sent.');
        this.name = 'OccurrencesNotSupported';
    }
}
