// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    OccurrenceLeaseResult,
    type OccurrenceClaimDetails
} from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import { ClientError, Status } from 'nice-grpc-common';
import type { ActivatedArtifact } from '../artifacts/ActivatedArtifact.js';
import type { ClientArtifactsActivator } from '../artifacts/ClientArtifactsActivator.js';
import { ArtifactCompletionFailed } from '../artifacts/ArtifactCompletionFailed.js';
import { ensureCommandResponse } from '../connection/callResults.js';
import { createLogger } from '../logging/createLogger.js';
import { deserializeTypedPayload } from '../readModels/deserializeReadModel.js';
import { runInBackgroundContext } from '../telemetry/runInBackgroundContext.js';
import { createOccurrenceContext, type OccurrenceContext } from './OccurrenceContext.js';
import { OccurrenceAttemptLifetime, leaseSeconds } from './OccurrenceAttemptLifetime.js';
import type { OccurrenceDeliveryEnvironment } from './OccurrenceDeliveryEnvironment.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import { occurrenceDelay } from './occurrenceDelay.js';
import { toClaim } from './occurrenceReplies.js';
import { TriggerNotValid } from './TriggerNotValid.js';
import { abandoned, unlessAborted } from './unlessAborted.js';

const renewalInterval = leaseSeconds * 1000 / 3;
const renewalRetryDelay = 1000;
const renewalRetries = 2;

/** @internal Activates a handler for one occurrence, when the client supplies an activator. */
export interface OccurrenceActivation {
    readonly activator: ClientArtifactsActivator;
    /** Builds the activation context of one occurrence. */
    readonly contextFor: (occurrence: OccurrenceContext) => Parameters<ClientArtifactsActivator>[1];
}

/** @internal Runs one claimed occurrence: the handler, the lease renewal and the settlement. */
export class OccurrenceAttempt {
    constructor(
        private readonly _environment: OccurrenceDeliveryEnvironment,
        private readonly _scope: OccurrenceDeliveryScope,
        private readonly _triggerType: Constructor,
        private readonly _handler: Constructor,
        private readonly _activation?: OccurrenceActivation
    ) {}

    /**
     * Runs the claim to its end: settled, abandoned (lease lost, budget spent) or cut off by the session.
     * @param claim - The claimed occurrence.
     * @param claimStarted - When the claim request started; the lease budget counts from here.
     * @param session - Aborted when the connection session ends.
     */
    async run(claim: OccurrenceClaimDetails, claimStarted: number, session: AbortSignal): Promise<void> {
        const lifetime = new OccurrenceAttemptLifetime(this._environment.clock, claimStarted, session);
        let renewal: Promise<void> = Promise.resolve();
        try {
            if (!lifetime.admit()) return;
            const context = createOccurrenceContext({
                ...toClaim(claim),
                namespace: this._scope.applicationScope ? undefined : this._scope.namespace,
                signal: lifetime.signal
            });
            renewal = runInBackgroundContext(() => this.renew(claim, lifetime));
            await runInBackgroundContext(() => this.handle(claim, context, lifetime));
        } finally {
            lifetime.abandon();
            if (lifetime.expired) {
                createLogger('@cratis/chronicle/occurrences', this._environment.logger).warn('Occurrence lease budget expired', { occurrenceId: claim.Id });
            }
            await renewal;
        }
    }

    private async handle(claim: OccurrenceClaimDetails, context: OccurrenceContext, lifetime: OccurrenceAttemptLifetime): Promise<void> {
        if (!lifetime.admit()) return;
        const outcome = await unlessAborted(this.invoke(claim.Payload, context, lifetime).then(() => undefined, (error: unknown) => ({ error })), lifetime.signal);
        // Disconnect, shutdown or supersession leaves the durable lease for reclamation.
        if (outcome === abandoned || lifetime.signal.aborted) return;
        if (outcome) {
            await this.fail(claim, outcome.error, lifetime);
            return;
        }
        await this.complete(claim, lifetime);
    }

    private async fail(claim: OccurrenceClaimDetails, error: unknown, lifetime: OccurrenceAttemptLifetime): Promise<void> {
        const admission = lifetime.admit(true);
        if (!admission) return;
        await admission.invoke(async signal => ensureCommandResponse('Occurrences.FailOccurrence', await this._environment.client.failOccurrence({
            ...this.address(claim),
            Error: error instanceof Error ? error.stack ?? String(error) : String(error)
        }, { signal })));
    }

    private async complete(claim: OccurrenceClaimDetails, lifetime: OccurrenceAttemptLifetime): Promise<void> {
        const admission = lifetime.admit(true);
        if (!admission) return;
        const result = await admission.invoke(async signal => ensureCommandResponse('Occurrences.CompleteOccurrence', await this._environment.client.completeOccurrence(this.address(claim), { signal })));
        if (result === abandoned) return;
        const known = [OccurrenceLeaseResult.Updated, OccurrenceLeaseResult.AlreadyCompleted, OccurrenceLeaseResult.OccurrenceLeaseLost];
        if (!known.includes(result.Status)) throw new TriggerNotValid('The kernel returned an unknown completion result.');
    }

    private address(claim: OccurrenceClaimDetails) {
        return {
            EventStore: this._environment.eventStore,
            Namespace: this._scope.namespace ?? '',
            ApplicationScope: this._scope.applicationScope,
            Trigger: claim.Trigger,
            OccurrenceId: claim.Id,
            Epoch: claim.Epoch
        };
    }

    private async invoke(payload: string, context: OccurrenceContext, lifetime: OccurrenceAttemptLifetime): Promise<void> {
        const activated = await this.activate(context);
        // Activation is asynchronous: the lease or the session may have ended meanwhile, and user code must not start after that.
        if (lifetime.signal.aborted || !lifetime.admit()) {
            await this.release(activated, false);
            return;
        }
        let started = false;
        try {
            const trigger = deserializeTypedPayload(this._triggerType, payload);
            // An activator may defer the callback, so the lease is checked again where the handler actually starts.
            const handle = async () => {
                if (lifetime.signal.aborted || !lifetime.admit()) return;
                started = true;
                await (activated.instance as { handle(trigger: unknown, context: OccurrenceContext): Promise<void> | void }).handle(trigger, context);
            };
            await (activated.run ? activated.run(handle) : handle());
        } catch (error) {
            await this.release(activated, started, error);
            throw error;
        }
        await this.release(activated, started);
    }

    private async activate(context: OccurrenceContext): Promise<ActivatedArtifact<object>> {
        if (!this._activation) return { instance: new (this._handler as new () => object)() };
        return this._activation.activator(this._handler as Constructor<object>, this._activation.contextFor(context));
    }

    // The lease is completed before the settlement and always disposed; a completion failure keeps the handler's error.
    // An activation whose handler never started is only disposed: there is nothing to complete, and a hanging completion must not keep it alive.
    private async release(activated: ActivatedArtifact<object>, started: boolean, processing?: unknown): Promise<void> {
        try {
            try {
                if (started) await activated.complete?.();
            } catch (error) {
                throw new ArtifactCompletionFailed(error, processing);
            }
        } finally {
            try {
                await activated.dispose?.();
            } catch (error) {
                createLogger('@cratis/chronicle/occurrences', this._environment.logger).error('Error disposing activated occurrence handler', { error });
            }
        }
    }

    private async renew(claim: OccurrenceClaimDetails, lifetime: OccurrenceAttemptLifetime): Promise<void> {
        try {
            while (await occurrenceDelay(renewalInterval, lifetime.signal)) {
                if (!await this.renewCycle(claim, lifetime)) return;
            }
        } catch (error) {
            if (lifetime.signal.aborted) return;
            createLogger('@cratis/chronicle/occurrences', this._environment.logger).warn('Occurrence lease renewal failed', { occurrenceId: claim.Id, error });
            lifetime.abandon();
        }
    }

    private async renewCycle(claim: OccurrenceClaimDetails, lifetime: OccurrenceAttemptLifetime): Promise<boolean> {
        const request = { ...this.address(claim), LeaseSeconds: leaseSeconds };
        for (let attempt = 0; ; attempt++) {
            const admission = lifetime.admit();
            if (!admission) return false;
            try {
                const result = await admission.invoke(async signal => ensureCommandResponse('Occurrences.RenewOccurrenceLease', await this._environment.client.renewOccurrenceLease(request, { signal })));
                if (result === abandoned) return false;
                if (result.Status === OccurrenceLeaseResult.Updated) return lifetime.accept(admission);
                lifetime.abandon();
                return false;
            } catch (error) {
                if (!(error instanceof ClientError && error.code === Status.UNAVAILABLE && attempt < renewalRetries)) throw error;
                createLogger('@cratis/chronicle/occurrences', this._environment.logger).warn('Occurrence lease renewal is retrying', { occurrenceId: claim.Id, attempt: attempt + 2 });
                if (!lifetime.canRetry()) return false;
                if (!await occurrenceDelay(renewalRetryDelay, lifetime.signal)) return false;
            }
        }
    }
}
