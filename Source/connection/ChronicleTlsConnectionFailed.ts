// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { TlsFailure } from './permanentTlsFailureIn.js';

/** The first connection could not be established because of the TLS setup. A later call on the same client tries again. */
export class ChronicleTlsConnectionFailed extends Error {
    /**
     * Creates a new {@link ChronicleTlsConnectionFailed} instance.
     * @param cause - The TLS failure of the last connection attempt. The message holds only its code.
     */
    constructor(cause: TlsFailure) {
        super(`Could not establish a TLS connection to Chronicle or its token endpoint: ${cause.code}`, { cause });
        this.name = 'ChronicleTlsConnectionFailed';
    }
}
