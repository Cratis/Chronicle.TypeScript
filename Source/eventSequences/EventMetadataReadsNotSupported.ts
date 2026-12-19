// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kernel does not support reading event metadata by sequence number. */
export class EventMetadataReadsNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support reading event metadata by sequence number.');
        this.name = 'EventMetadataReadsNotSupported';
    }
}
