// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Internal settings shared by the database endpoint builders. */
export interface DatabaseSettings {
    readonly host: string;
    readonly database: string;
    readonly username: string;
    readonly password: string;
    readonly port: number;
}
