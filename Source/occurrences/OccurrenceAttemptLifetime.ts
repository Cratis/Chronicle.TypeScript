// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrenceClock } from './OccurrenceDeliveryEnvironment.js';
import { abandoned, unlessAborted } from './unlessAborted.js';

/** @internal The lease length of every claim, in seconds. */
export const leaseSeconds = 60;

/** @internal How long before the kernel lease expires the attempt gives up, so a late stall or clock skew does not overlap a redelivery. */
export const leaseHeadroomMilliseconds = 5000;

/** @internal One admitted kernel call within an attempt; it can be used once. */
export class OccurrenceOperation {
    private _used = false;

    constructor(readonly timestamp: number, private readonly _signal: AbortSignal) {}

    /**
     * Runs the call. The wait ends when the attempt is abandoned, without cancelling the call for anyone else.
     * @param call - The kernel call, given the attempt's signal.
     * @returns The result, or {@link abandoned} when the attempt ended first.
     */
    invoke<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T | typeof abandoned> {
        if (this._used) throw new Error('An occurrence operation admission can only be used once.');
        this._used = true;
        return unlessAborted(call(this._signal), this._signal);
    }
}

/**
 * @internal Bounds one delivery attempt to the lease: sixty seconds from the claim, re-anchored by each timely
 * renewal. The attempt is abandoned when the budget is spent, when it is abandoned explicitly, or when the session ends.
 */
export class OccurrenceAttemptLifetime {
    private readonly _controller = new AbortController();
    private readonly _budget = leaseSeconds * 1000 - leaseHeadroomMilliseconds;
    private readonly _onSession = () => this.abandon();
    private _anchor: number;
    private _abandoned = false;
    private _expired = false;
    private _settled = false;
    private _timer?: ReturnType<typeof setTimeout>;

    constructor(private readonly _clock: OccurrenceClock, anchor: number, private readonly _session: AbortSignal) {
        this._anchor = anchor;
        _session.addEventListener('abort', this._onSession, { once: true });
        this.watch();
    }

    /** Aborted when the attempt must stop. */
    get signal(): AbortSignal {
        return this._controller.signal;
    }

    /** Whether the lease budget ran out. */
    get expired(): boolean {
        return this._expired;
    }

    /**
     * Admits an operation while the attempt is alive.
     * @param settlement - True for completing or failing; at most one settlement is admitted.
     * @returns The admission, or undefined when the attempt has ended.
     */
    admit(settlement = false): OccurrenceOperation | undefined {
        const now = this._clock.now();
        if (this.active(now) && (!settlement || !this._settled)) {
            if (settlement) this._settled = true;
            return new OccurrenceOperation(now, this.signal);
        }
        this.abandon();
        return undefined;
    }

    /**
     * Re-anchors the budget on the start of a renewal that succeeded in time.
     * @param operation - The admitted renewal.
     * @returns False when the attempt ended meanwhile.
     */
    accept(operation: OccurrenceOperation): boolean {
        if (this.active(this._clock.now())) {
            this._anchor = operation.timestamp;
            return true;
        }
        this.abandon();
        return false;
    }

    /** Whether more than a second of the budget remains for another try. */
    canRetry(): boolean {
        const now = this._clock.now();
        if (this.active(now) && this.remaining(now) > 1000) return true;
        this.abandon();
        return false;
    }

    /** Ends the attempt: aborts the signal and stops the watchdog. */
    abandon(): void {
        if (this._abandoned) return;
        this._abandoned = true;
        clearTimeout(this._timer);
        this._session.removeEventListener('abort', this._onSession);
        this._controller.abort();
    }

    private active(now: number): boolean {
        return !this._abandoned && !this._session.aborted && this.remaining(now) > 0;
    }

    private remaining(now: number): number {
        return this._budget - (now - this._anchor);
    }

    // An earlier deadline is safe: the current anchor is checked again whenever the timer fires.
    private watch(): void {
        if (this._abandoned) return;
        const now = this._clock.now();
        const remaining = this.active(now) ? this.remaining(now) : 0;
        this._expired = remaining <= 0 && !this._session.aborted;
        if (remaining <= 0) {
            this.abandon();
            return;
        }
        this._timer = setTimeout(() => this.watch(), remaining);
        this._timer.unref?.();
    }
}
