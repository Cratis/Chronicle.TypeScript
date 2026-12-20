// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

export { EventSequenceId } from './EventSequenceId.js';
export { EventSequenceNumber } from './EventSequenceNumber.js';
export type { AppendError } from './AppendError.js';
export type { ConcurrencyViolation } from './ConcurrencyViolation.js';
export type { ConstraintViolation } from './ConstraintViolation.js';
export type { AppendResult } from './AppendResult.js';
export { AppendOutcome } from './AppendOutcome.js';
export { IdempotencyConflictReason } from './IdempotencyConflictReason.js';
export type { IdempotencyKeyConflict } from './IdempotencyKeyConflict.js';
export type { IdempotentAppendResult } from './IdempotentAppendResult.js';
export { IdempotentAppendsNotSupported } from './IdempotentAppendsNotSupported.js';
export { RevisionsNotSupported } from './RevisionsNotSupported.js';
export { idempotentAppendsCapability } from './idempotentAppendContracts.js';
export type { AppendedEventWithResult } from './AppendedEventWithResult.js';
export type { AppendOptions } from './AppendOptions.js';
export type { EventEnrichmentProvider } from './EventEnrichmentProvider.js';
export type { EventEnrichmentContext } from './EventEnrichmentContext.js';
export type { CompensateOptions } from './CompensateOptions.js';
export type { ClosedStream } from './ClosedStream.js';
export { ClosedStreamDimensions } from './ClosedStreamDimensions.js';
export { ClosedStreamOrigin } from './ClosedStreamOrigin.js';
export { ClosedStreamScope } from './ClosedStreamScope.js';
export { ClosedStreamScopesNotSupported } from './ClosedStreamScopesNotSupported.js';
export { UnknownCompleteStreamError } from './UnknownCompleteStreamError.js';
export { CompleteStreamError } from './CompleteStreamError.js';
export { NamedTagsWithRegisteredEventSourceNotSupported } from './NamedTagsWithRegisteredEventSourceNotSupported.js';
export { ContentVerificationResult } from './ContentVerificationResult.js';
export { PreparedEvent } from './PreparedEvent.js';
export { PreparedEventBelongsToAnotherSequence } from './PreparedEventBelongsToAnotherSequence.js';
export type { CompleteStreamResult } from './CompleteStreamResult.js';
export type { ConcurrencyScope } from './ConcurrencyScope.js';
export { ConcurrencyScopeBuilder } from './ConcurrencyScopeBuilder.js';
export { ConcurrencyScopeStreamDoesNotMatchAppend } from './ConcurrencyScopeStreamDoesNotMatchAppend.js';
export { ConcurrencyScopeStrategies } from './ConcurrencyScopeStrategies.js';
export type { ConcurrencyScopeStrategy } from './ConcurrencyScopeStrategy.js';
export type { ConcurrencyScopeStrategyContext } from './ConcurrencyScopeStrategyContext.js';
export type { EventForEventSourceId } from './EventForEventSourceId.js';
export type { WaitForCompletionResult } from './WaitForCompletionResult.js';
export type { WaitForCompletionOptions } from './WaitForCompletionOptions.js';
export type { IEventSequence } from './IEventSequence.js';
export type { IEventLog } from './IEventLog.js';
export type { ITransactionalEventSequence } from './ITransactionalEventSequence.js';
export { EventSequence } from './EventSequence.js';
export { EventLog } from './EventLog.js';
export { TransactionalEventSequence } from './TransactionalEventSequence.js';
export {
    CancelScheduledAppendStatus,
    ScheduleAppendStatus,
    ScheduledAppendState,
    appendWithSchedulesCapability,
    scheduledAppendsCapability
} from './ScheduledAppends.js';
export type {
    AppendManyWithSchedulesResult,
    CancelScheduledAppendResult,
    ScheduleAppendOptions,
    ScheduleAppendResult,
    ScheduledAppend,
    ScheduledAppendsQuery,
    ScheduledEvent
} from './ScheduledAppends.js';
export { ScheduledAppendsNotSupported } from './ScheduledAppendsNotSupported.js';
export { EventSequenceReadDirection } from './EventSequenceReadDirection.js';
export type { EventSequenceFilter } from './EventSequenceFilter.js';
export type { EventSequencePageRequest } from './EventSequencePageRequest.js';
export type { EventSequencePage } from './EventSequencePage.js';
export { maxEventMetadataLocators } from './EventMetadata.js';
export type { EventMetadata } from './EventMetadata.js';
export type { ResolvedIdentity } from './ResolvedIdentity.js';
export { InitiatorType } from './InitiatorType.js';
export { IdentityResolution } from './IdentityResolution.js';
export { TooManyEventLocators } from './TooManyEventLocators.js';
export { EventMetadataReadsNotSupported } from './EventMetadataReadsNotSupported.js';
export { ErasedPropertiesReadsNotSupported } from './ErasedPropertiesReadsNotSupported.js';
export { PagedReadsNotSupported } from './PagedReadsNotSupported.js';
