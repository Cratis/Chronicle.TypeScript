// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The first connection could not be established because of the TLS setup. A later call on the same client tries again. */
export class ChronicleTlsConnectionFailed extends Error {
    /**
     * Creates a new {@link ChronicleTlsConnectionFailed} instance.
     * @param cause - The failure of the last connection attempt.
     */
    constructor(cause: unknown) {
        super(`Could not establish a TLS connection to Chronicle: ${(cause as { details?: string }).details ?? String(cause)}`, { cause });
        this.name = 'ChronicleTlsConnectionFailed';
    }
}
