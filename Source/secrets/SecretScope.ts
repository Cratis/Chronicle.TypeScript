// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The scope a stored secret is visible in.
 *
 * - `'global'`: every event store sees it, so only an administrator can set it.
 * - `'eventStore'`: every namespace of the event store sees it. This is the default.
 * - `'namespace'`: only the namespace of the event store the client uses sees it, and it takes precedence over a secret
 *   of the same name in the event store or globally.
 */
export type SecretScope = 'global' | 'eventStore' | 'namespace';
