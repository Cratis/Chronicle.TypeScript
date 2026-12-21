// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** What {@link unlessAborted} resolves to when the signal aborts first. */
export const abandoned = Symbol('abandoned');

/**
 * Stops waiting for a shared operation when the signal aborts, without cancelling the operation for anyone else.
 * A later rejection of the abandoned operation is handled, so it never surfaces as unhandled.
 * @param pending - The shared operation.
 * @param signal - Stops the wait when aborted.
 * @returns The operation's value, or {@link abandoned} when the signal aborted before the value could be used.
 */
export function unlessAborted<T>(pending: Promise<T>, signal: AbortSignal | undefined): Promise<T | typeof abandoned> {
    if (!signal) return pending;
    if (signal.aborted) {
        pending.catch(() => undefined);
        return Promise.resolve(abandoned);
    }
    return new Promise<T | typeof abandoned>((resolve, reject) => {
        const stopWaiting = () => resolve(abandoned);
        signal.addEventListener('abort', stopWaiting, { once: true });
        pending.then(
            value => resolve(signal.aborted ? abandoned : value),
            error => signal.aborted ? resolve(abandoned) : reject(error)
        ).finally(() => signal.removeEventListener('abort', stopWaiting));
    });
}
