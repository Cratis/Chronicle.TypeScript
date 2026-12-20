// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionCallObserver } from '../../EventStoreStartupTracker.js';
import type { Constructor } from '@cratis/fundamentals';
import type { IClientArtifactsProvider } from '../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../connection/ChronicleConnection.js';
import type { EventForEventSourceId } from '../../eventSequences/EventForEventSourceId.js';
import { EventSequence } from '../../eventSequences/EventSequence.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import type { IEventSequence } from '../../eventSequences/IEventSequence.js';
import type { Projections } from '../../projections/Projections.js';
import type { IUnitOfWorkManager } from '../../transactions/IUnitOfWorkManager.js';
import { getReadModelId } from '../readModel.js';
import { assessDecisionRead, type DecisionReadAssessment } from './assessDecisionRead.js';
import { checkDecisionReadAgreement } from './checkDecisionReadAgreement.js';
import { collectDecisionReadScopes, getDecisionReadsTransportGeneration, protectDecisionRead } from './decisionReadScopes.js';
import { getDecisionConflicts } from './getDecisionConflicts.js';
import type { DecisionConflict } from './DecisionConflict.js';
import type { DecisionRead } from './DecisionRead.js';
import type { DecisionReadAdmission } from './DecisionReadAdmission.js';
import { DecisionReadRefusalReason } from './DecisionReadRefusalReason.js';
import { DecisionReadRefused } from './DecisionReadRefused.js';
import { DecisionReadRequiresUnitOfWork } from './DecisionReadRequiresUnitOfWork.js';
import { DecisionReadTargetMismatch } from './DecisionReadTargetMismatch.js';
import { foldDecisionRead } from './foldDecisionRead.js';
import type { GuardedAppendResult } from './GuardedAppendResult.js';
import type { IDecisionRead } from './IDecisionRead.js';
import type { IDecisionReads } from './IDecisionReads.js';
import { UnitOfWorkDecisionReadsNotSupported } from './UnitOfWorkDecisionReadsNotSupported.js';

const canonicalGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Implements detached decision reads against registered event-log projections. */
export class DecisionReads implements IDecisionReads {
    private readonly _assessments = new Map<Constructor, DecisionReadAssessment>();
    private readonly _agreements = new Map<Constructor, Promise<void>>();
    private _registrationVersion = -1;

    /** @internal Tracks the projection interactions of a client-owned event store. */
    observeProjectionCalls?: () => ProjectionCallObserver;

    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection,
        private readonly _artifacts: IClientArtifactsProvider,
        private readonly _projections: Projections,
        private readonly _unitOfWorkManager?: IUnitOfWorkManager
    ) {}

    /** @inheritdoc */
    admit(type: Constructor): DecisionReadAdmission {
        const assessment = this.assess(type);
        return assessment.isAdmitted ? { isAdmitted: true } : { isAdmitted: false, reason: assessment.reason };
    }

    /** @inheritdoc */
    async get<T>(type: Constructor<T>, key: string): Promise<DecisionRead<T>> {
        if (!this._unitOfWorkManager?.hasCurrent) throw new DecisionReadRequiresUnitOfWork();
        const unitOfWork = this._unitOfWorkManager.current;
        if (!unitOfWork.addDecisionRead) throw new UnitOfWorkDecisionReadsNotSupported();
        const read = await this.getDetached(type, key);
        unitOfWork.addDecisionRead(read);
        return read;
    }

    /** @inheritdoc */
    async getDetached<T>(type: Constructor<T>, key: string): Promise<DecisionRead<T>> {
        const assessment = this.assess(type);
        if (!assessment.isAdmitted) throw new DecisionReadRefused(assessment.reason, type);
        if (!key || key === '*' || key.includes('#') || key !== key.trim() || (assessment.guidKey && !canonicalGuid.test(key))) {
            throw new DecisionReadRefused(DecisionReadRefusalReason.InvalidKey, type);
        }

        await this.ensureAgreement(type, assessment);
        const { definition, eventTypes } = assessment;
        const target = { eventStore: this._eventStore, namespace: this._namespace };
        // Captured before the fold: a reconnect during the fold leaves the read bound to the older transport and refused later.
        const transportGeneration = this._connection.transportGeneration;
        const { boundary, instance } = await foldDecisionRead(this._connection, {
            EventStore: target.eventStore, Namespace: target.namespace, ReadModelIdentifier: definition.ReadModel, ReadModelKey: key
        }, type, eventTypes.map(eventType => eventType.id.value).join(','));
        return protectDecisionRead(type, { key, instance }, target, { sequenceNumber: boundary, eventSourceId: true, eventTypes },
            { connection: this._connection, transportGeneration });
    }

    /** @inheritdoc */
    async appendMany(sequence: IEventSequence, events: EventForEventSourceId[], guardedBy: readonly IDecisionRead[]): Promise<GuardedAppendResult> {
        if (sequence.id.value !== EventSequenceId.eventLog.value) throw new DecisionReadTargetMismatch();
        if (guardedBy.length === 0) throw new Error('At least one decision read is required.');
        if (!(sequence instanceof EventSequence)) throw new DecisionReadTargetMismatch();
        const scopes = collectDecisionReadScopes(guardedBy, sequence);
        const transportGeneration = getDecisionReadsTransportGeneration(guardedBy, sequence);

        const result = await sequence.appendManyGuarded(events, scopes, undefined, [], transportGeneration);
        return {
            ...result,
            conflicts: this.getConflicts(result, guardedBy)
        };
    }

    /** @inheritdoc */
    getConflicts(result: Pick<GuardedAppendResult, 'concurrencyViolations'>, reads: readonly IDecisionRead[]): DecisionConflict[] {
        return getDecisionConflicts(result.concurrencyViolations, reads);
    }

    private assess(type: Constructor): DecisionReadAssessment {
        if (this._registrationVersion !== this._projections.registrationVersion) {
            this._assessments.clear();
            this._agreements.clear();
            this._registrationVersion = this._projections.registrationVersion;
        }
        const cached = this._assessments.get(type);
        if (cached) return cached;
        const assessment = assessDecisionRead(type, this._artifacts.reducers, this._projections.getDefinitionsForReadModel(getReadModelId(type)));
        this._assessments.set(type, assessment);
        return assessment;
    }

    private async ensureAgreement(type: Constructor, assessment: Extract<DecisionReadAssessment, { isAdmitted: true }>): Promise<void> {
        const agreement = this._agreements.get(type) ?? checkDecisionReadAgreement(this._connection, this._eventStore, type, assessment, this.observeProjectionCalls?.());
        this._agreements.set(type, agreement);
        try {
            await agreement;
        } catch (error) {
            if (this._agreements.get(type) === agreement) this._agreements.delete(type);
            throw error;
        }
    }
}
