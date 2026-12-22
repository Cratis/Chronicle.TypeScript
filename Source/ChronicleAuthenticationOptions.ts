// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** External OAuth configuration for client credentials authentication. */
export interface ChronicleAuthenticationOptions {
    /** Absolute HTTPS authority URL. Its OpenID configuration supplies the token endpoint unless tokenEndpoint is set. */
    readonly authority?: string;

    /** Absolute HTTPS token endpoint. Takes precedence over authority and skips discovery. */
    readonly tokenEndpoint?: string;

    /**
     * Overrides external token endpoint authentication. Without an override, prefers `client_secret_post`
     * when advertised or when discovery supplies no method list; otherwise uses `client_secret_basic` if advertised.
     */
    readonly tokenEndpointAuthMethod?: 'client_secret_basic' | 'client_secret_post';

    /** Optional OAuth scope, sent only to an external token endpoint. */
    readonly scope?: string;
}
