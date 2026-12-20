// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import type { EventTypeId } from '../events/EventTypeId.js';
import type { IEventTypes } from '../events/IEventTypes.js';

/** The selected event types of an in-process event store; there is no kernel to discover for or register with. */
export class InProcessEventTypes implements IEventTypes {
    private readonly _types: readonly Constructor[];
    private readonly _byId: ReadonlyMap<string, Constructor>;

    constructor(types: readonly Constructor[]) {
        this._types = [...types];
        this._byId = new Map(this._types.map(type => [getEventTypeFor(type).id.value, type]));
    }

    /** A copy of the selected event types; changing it does not change the store. */
    get all(): Constructor[] {
        return [...this._types];
    }

    async discover(): Promise<void> {}

    async register(): Promise<void> {}

    hasFor(id: EventTypeId): boolean {
        return this._byId.has(id.value);
    }

    getTypeFor(id: EventTypeId): Constructor {
        const type = this._byId.get(id.value);
        if (!type) throw new Error(`No event type registered for id '${id.value}'.`);
        return type;
    }
}
