// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * An event whose instance is created only if tag resolution reads it: a prepared event keeps just its captured content.
 * @internal
 */
export class DeferredEvent {
    private _instance?: object;

    constructor(readonly type: Function, private readonly _create: () => object) { }

    get instance(): object {
        return this._instance ??= this._create();
    }
}
