// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { NamedTag } from './NamedTag.js';

/**
 * An event whose instance is created only if tag resolution reads it: a prepared event keeps just its captured content
 * and the audience tags read from the original event.
 * @remarks
 * The instance is created at most once. A failure is kept and rethrown on every read, and by {@link throwIfFailed},
 * so a reader that catches it cannot hide it from the append.
 * @internal
 */
export class DeferredEvent {
    private _instance?: object;
    private _failure?: { readonly error: unknown };

    constructor(readonly type: Function, readonly audience: readonly NamedTag[], private readonly _create: () => object) { }

    get instance(): object {
        this.throwIfFailed();
        if (this._instance) return this._instance;
        try {
            return this._instance = this._create();
        } catch (error) {
            this._failure = { error };
            throw error;
        }
    }

    /** Rethrows the failure of an earlier attempt to create the instance, if any. */
    throwIfFailed(): void {
        if (this._failure) throw this._failure.error;
    }
}
