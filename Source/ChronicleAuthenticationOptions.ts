// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** External OAuth configuration for client credentials authentication. */
export interface ChronicleAuthenticationOptions {
    /** Absolute HTTPS authority URL. Its OpenID configuration supplies the token endpoint unless tokenEndpoint is set. */
    readonly authority?: string;

    /** Absolute HTTPS token endpoint. Takes precedence over authority and skips discovery. */
    readonly tokenEndpoint?: string;

    /** Optional OAuth scope, sent only to an external token endpoint. */
    readonly scope?: string;
}
