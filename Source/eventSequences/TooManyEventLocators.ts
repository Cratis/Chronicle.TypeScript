// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The read exceeds the maximum number of event metadata locators. */
export class TooManyEventLocators extends Error {
    constructor() {
        super('At most 500 event locators can be read at once.');
        this.name = 'TooManyEventLocators';
    }
}
