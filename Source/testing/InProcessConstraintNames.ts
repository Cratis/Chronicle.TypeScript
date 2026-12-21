// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ConstraintId } from '../events/constraints/ConstraintId.js';
import type { IConstraints } from '../events/constraints/IConstraints.js';

/** The compiled constraint names of an in-process event store; its sequences validate them on append. */
export class InProcessConstraintNames implements IConstraints {
    constructor(private readonly _names: ReadonlySet<string>) {}

    async discover(): Promise<void> {}

    async register(): Promise<void> {}

    hasFor(id: ConstraintId): boolean {
        return this._names.has(id.value);
    }
}
