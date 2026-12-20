// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * An event whose instance is created only if tag resolution reads it: a prepared event keeps just its captured content.
 * @remarks
 * The instance is created at most once. A failure is kept and rethrown on every read, and by {@link throwIfFailed},
 * so a reader that catches it cannot hide it from the append.
 * @internal
 */
export class DeferredEvent {
    private _instance?: object;
    private _failure?: { readonly error: unknown };

    constructor(readonly type: Function, private readonly _create: () => object) { }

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
