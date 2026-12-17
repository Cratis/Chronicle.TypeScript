// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

interface BuilderRouting {
    explicitSequence?: string;
    // Only the root builder's From and EntersOn declarations determine its source store.
    readonly eventTypes: Set<Function>;
}

const routing = new WeakMap<object, BuilderRouting>();

/** Tracks routing declarations that the defaulted wire definition cannot represent. */
export function projectionBuilderRouting(builder: object): BuilderRouting {
    let state = routing.get(builder);
    if (!state) {
        state = { eventTypes: new Set() };
        routing.set(builder, state);
    }
    return state;
}
