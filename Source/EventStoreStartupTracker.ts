// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStoreStartupState } from './EventStoreStartupState.js';
import type { EventStoreStartupStatus } from './EventStoreStartupStatus.js';
import type { RegistrationArtifactKind } from './RegistrationArtifactKind.js';

/** @internal Starts observing RPCs in the connection epoch that owns the operation. */
export type ProjectionCallObserver = <T>(call: () => Promise<T>, qualifies?: (reply: T) => boolean) => Promise<T>;

/** Tracks one handle without polling the kernel. Each connection has independent projection evidence. */
export class EventStoreStartupTracker {
    private _state = EventStoreStartupState.Connecting;
    private _pending = new Set<RegistrationArtifactKind>();
    private _calls = new Map<symbol, number>();
    private _lastSuccess: number | null = null;

    get snapshot(): EventStoreStartupStatus {
        const oldest = this._calls.values().next().value;
        return {
            state: this._state,
            pendingArtifacts: new Set(this._pending),
            lastSuccessfulProjectionInteraction: this._lastSuccess === null ? null : new Date(this._lastSuccess),
            oldestOutstandingProjectionCallAge: oldest === undefined ? null : performance.now() - oldest
        };
    }

    start(kinds: readonly RegistrationArtifactKind[]): Set<RegistrationArtifactKind> {
        this._state = EventStoreStartupState.Registering;
        return this._pending = new Set(kinds);
    }

    finish(state: EventStoreStartupState, attempt = this._pending): void {
        if (attempt !== this._pending) return;
        this._state = state;
        this._pending = new Set();
    }

    reset(state: EventStoreStartupState): void {
        this.finish(state);
        this._calls = new Map();
        this._lastSuccess = null;
    }

    projectionObserver(): ProjectionCallObserver {
        const calls = this._calls;
        return async (call, qualifies) => {
            const id = Symbol();
            calls.set(id, performance.now());
            try {
                const result = await call();
                if (this._calls === calls && qualifies?.(result)) this._lastSuccess = Date.now();
                return result;
            } finally {
                calls.delete(id);
            }
        };
    }
}
