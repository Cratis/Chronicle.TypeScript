// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * @internal Waits for a time, ending early when the signal aborts.
 * @param milliseconds - How long to wait.
 * @param signal - Ends the wait early.
 * @returns True when the time passed, false when the signal aborted first.
 */
export function occurrenceDelay(milliseconds: number, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return Promise.resolve(false);
    return new Promise<boolean>(resolve => {
        const stop = () => {
            clearTimeout(timer);
            resolve(false);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', stop);
            resolve(true);
        }, milliseconds);
        timer.unref?.();
        signal.addEventListener('abort', stop, { once: true });
    });
}
