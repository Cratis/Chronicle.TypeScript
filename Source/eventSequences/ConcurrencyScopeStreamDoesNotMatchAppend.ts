// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The exception that is thrown when a concurrency scope built for one stream of an event source definition is passed
 * with an append that routes to another stream of the same definition.
 */
export class ConcurrencyScopeStreamDoesNotMatchAppend extends Error {
    constructor(readonly eventSource: string, readonly scopeStream: string, readonly appendStream: string | undefined) {
        super(`Concurrency scope for '${eventSource}.${scopeStream}' does not match append to '${eventSource}.${appendStream ?? ''}'. ` +
            'Build a scope without forEventSource to intentionally guard another stream.');
        this.name = 'ConcurrencyScopeStreamDoesNotMatchAppend';
    }
}
