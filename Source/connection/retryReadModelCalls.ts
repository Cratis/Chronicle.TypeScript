// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { MaterializedReadModelsDefinition, ReadModelsDefinition, type GetInstanceByKeyRequest } from '@cratis/chronicle.contracts';
import { ClientError, Status, type CallOptions, type ClientMiddleware, type ClientMiddlewareCall } from 'nice-grpc-common';
import { CallDeadlineExceeded } from './CallDeadlineExceeded.js';

const maxAttempts = 5;
const maxWait = 10_000;
const byKey = `/${ReadModelsDefinition.fullName}/${ReadModelsDefinition.methods.getInstanceByKey.name}`;
const readMethods = new Set([
    byKey,
    `/${ReadModelsDefinition.fullName}/${ReadModelsDefinition.methods.getAllInstances.name}`,
    `/${MaterializedReadModelsDefinition.fullName}/${MaterializedReadModelsDefinition.methods.getInstances.name}`
]);

type UnaryCall<Request, Response> = ClientMiddlewareCall<Request, Response> & { requestStream: false; responseStream: false };

/** Checks the unary read allowlist and excludes keyed reads that can open server-side session state. */
export function isRetryableRead<Request, Response>(call: ClientMiddlewareCall<Request, Response>): call is UnaryCall<Request, Response> {
    if (call.requestStream || call.responseStream) return false;
    if (call.method.path !== byKey) return readMethods.has(call.method.path);
    return !(call.request as Partial<GetInstanceByKeyRequest> | undefined)?.SessionId;
}

/** Keeps the attempt and time budgets around the RPC, including any resend after token refresh. */
export function retryReadModelCalls(
    authenticate: ClientMiddleware,
    isClosed: () => boolean,
    disconnectSignal: AbortSignal,
    timeoutFor?: (path: string) => number | undefined
): ClientMiddleware {
    return async function* (call, options) {
        if (!isRetryableRead(call)) return yield* authenticate(call, options);
        const budget = new ReadRetryBudget(call.method.path, isClosed, disconnectSignal, timeoutFor?.(call.method.path), options.signal);
        try {
            return yield* authenticate({
                ...call,
                next: (request, attemptOptions) => retryUnavailable(call.next, request, attemptOptions, budget)
            }, { ...options, signal: budget.signal });
        } finally {
            budget.dispose();
        }
    };
}

async function* retryUnavailable<Request, Response>(
    next: UnaryCall<Request, Response>['next'],
    request: Request | AsyncIterable<Request>,
    options: CallOptions,
    budget: ReadRetryBudget
): AsyncGenerator<never, Response, undefined> {
    while (true) {
        budget.startAttempt();
        let retryAfter: string | undefined;
        try {
            return yield* next(request, {
                ...options,
                onTrailer(trailer) {
                    retryAfter = trailer.get('retry-after');
                    options.onTrailer?.(trailer);
                }
            });
        } catch (error) {
            await budget.waitAfterFailure(error, retryAfter);
        }
    }
}

/** Tracks the first-attempt deadline separately from the sum of retry delays. */
class ReadRetryBudget {
    readonly signal: AbortSignal | undefined;
    private readonly _deadline: AbortController | undefined;
    private readonly _waitSignal: AbortSignal;
    private _deadlineAt = Infinity;
    private _deadlineTimer?: ReturnType<typeof setTimeout>;
    private _attempts = 0;
    private _waited = 0;
    private _backoff = 1_000;
    private _lastError: unknown;

    constructor(
        private readonly _path: string,
        private readonly _isClosed: () => boolean,
        disconnectSignal: AbortSignal,
        private readonly _timeout: number | undefined,
        private readonly _callerSignal?: AbortSignal
    ) {
        this._deadline = _timeout === undefined ? undefined : new AbortController();
        this.signal = this._deadline && _callerSignal ? AbortSignal.any([this._deadline.signal, _callerSignal]) : this._deadline?.signal ?? _callerSignal;
        this._waitSignal = this.signal ? AbortSignal.any([this.signal, disconnectSignal]) : disconnectSignal;
    }

    startAttempt(): void {
        this._callerSignal?.throwIfAborted();
        if (this._attempts === 0) this.startDeadline();
        else if (this.cannotRetry()) throw this._lastError;
        this._attempts++;
    }

    async waitAfterFailure(error: unknown, retryAfter: string | undefined): Promise<void> {
        this._lastError = error;
        if (!isUnavailable(error) || this.cannotRetry()) throw error;
        const wait = retryDelay(retryAfter, this._backoff, maxWait - this._waited);
        if (wait === undefined || performance.now() + wait >= this._deadlineAt) throw error;
        await this.wait(wait, error);
        this._waited += wait;
        this._backoff = Math.min(this._backoff * 1.5, maxWait);
    }

    dispose(): void {
        clearTimeout(this._deadlineTimer);
    }

    private cannotRetry(): boolean {
        return this._attempts === maxAttempts || performance.now() >= this._deadlineAt || this._isClosed();
    }

    private startDeadline(): void {
        const timeout = this._timeout;
        if (timeout === undefined) return;
        this._deadlineAt = performance.now() + timeout;
        this._deadlineTimer = setTimeout(() => {
            const cause = new ClientError(this._path, Status.DEADLINE_EXCEEDED, 'Deadline exceeded');
            this._deadline?.abort(new CallDeadlineExceeded(this._path, timeout, cause));
        }, timeout);
    }

    private async wait(milliseconds: number, error: ClientError): Promise<void> {
        try {
            if (milliseconds > 0) await delay(milliseconds, this._waitSignal);
            this._waitSignal.throwIfAborted();
        } catch {
            this._callerSignal?.throwIfAborted();
            // On disconnect or deadline there was no next RPC to time out.
            throw error;
        }
    }
}

function isUnavailable(error: unknown): error is ClientError {
    return error instanceof ClientError && error.code === Status.UNAVAILABLE;
}

function retryDelay(retryAfter: string | undefined, backoff: number, remaining: number): number | undefined {
    const serverWait = retryAfter !== undefined && /^[0-9]+$/.test(retryAfter) ? Number(retryAfter) * 1_000 : undefined;
    const base = serverWait ?? backoff;
    if (base > remaining) return undefined;
    const jitter = Math.random() * 0.2;
    const adjusted = serverWait === undefined ? Math.round(base * (0.8 + jitter * 2)) : base + Math.floor(base * jitter);
    return Math.min(remaining, adjusted);
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', abort);
            resolve();
        }, milliseconds);
        const abort = () => {
            clearTimeout(timer);
            reject(signal?.reason);
        };
        signal?.addEventListener('abort', abort, { once: true });
    });
}
