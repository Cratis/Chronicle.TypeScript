// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { SecretDescription } from './SecretDescription.js';
import type { SecretScope } from './SecretScope.js';

/**
 * The write-only store of secrets an event store keeps for the credentials its external service operations use.
 *
 * A secret is set by name and never read back: the kernel resolves it when it builds a request, and
 * {@link ISecrets.list} returns names and scopes only. An operation refers to a secret by name with
 * `withSecretHeader` and `withSecretValue`, so a credential is neither part of a registration nor recorded in an event.
 * Needs a Chronicle kernel with the secret store.
 */
export interface ISecrets {
    /**
     * Stores a secret, replacing the one with the same name and scope.
     * @param name - The name operations refer to the secret by: 1 to 200 letters, digits or `- _ . @ :`.
     * @param value - The value. It is sent to the kernel and never returned.
     * @param scope - The scope; the event store by default. `'namespace'` is the namespace of this client.
     */
    set(name: string, value: string, scope?: SecretScope): Promise<void>;

    /**
     * Removes a secret.
     * @param name - The name of the secret.
     * @param scope - The scope; the event store by default.
     * @returns True when the secret existed; false otherwise.
     */
    remove(name: string, scope?: SecretScope): Promise<boolean>;

    /**
     * Lists the secrets the event store can see: the global ones, its own and those of each of its namespaces. Names and scopes only.
     * @returns The description of each secret.
     */
    list(): Promise<SecretDescription[]>;
}
