// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Constructor } from '@cratis/fundamentals';
import { FailedPartition } from '../observation/FailedPartition.js';
import { JobId } from '../jobs/JobId.js';
import { ProjectionId } from './ProjectionId.js';
import { ProjectionQueryResult } from './ProjectionQueryResult.js';
import { ProjectionState } from './ProjectionState.js';
import type { IProjectionBuilderFor } from './declarative/IProjectionBuilderFor.js';
import type { FastForwardResult } from '../observation/FastForwardResult.js';
import type { ProjectionCaughtUpResult } from './ProjectionCaughtUpResult.js';
import type { WaitTillCaughtUpOptions } from './WaitTillCaughtUpOptions.js';

/**
 * Defines a system to work with projections, including discovery, registration and operating
 * on projections that are known to the Chronicle Kernel.
 */
export interface IProjections {
    /**
     * Discovers all projections from the registered client artifacts.
     * @returns A promise that resolves when discovery is complete.
     */
    discover(): Promise<void>;

    /**
     * Registers all discovered and retained runtime projections with the Chronicle Kernel.
     * @returns A promise that resolves when registration is complete.
     */
    register(): Promise<void>;

    /**
     * Registers a projection explicitly, without discovering its read model or a projection class.
     * @param readModelType - Constructor of the read model maintained by this projection.
     * @param define - Callback using the same fluent builder as a declarative projection.
     * @param id - Projection identifier. Defaults to the read model identifier.
     * @returns A promise resolving after the kernel acknowledges registration.
     * @remarks The definition is compiled immediately and retained only after successful registration.
     * Later discovery does not remove it; register() sends it again, including on reconnect.
     * An identifier already discovered, retained or being registered is rejected rather than replaced.
     * A read model cannot have another projection, and variants must be registered together through discovery.
     */
    registerFor<TReadModel>(readModelType: Constructor<TReadModel>, define: (builder: IProjectionBuilderFor<TReadModel>) => void,
        id?: ProjectionId | string): Promise<void>;

    /**
     * Registers the decorator-based projection on a read model without requiring its discovery.
     * @param readModelType - Constructor carrying model-bound projection decorators.
     * @returns A promise resolving after the kernel acknowledges registration.
     * @remarks Uses the read model identifier as the projection identifier. An already-discovered model
     * with the same constructor is registered and retained at runtime; later discovery skips that model.
     * Repeating this call for the same retained model-bound constructor and identifier is a no-op.
     * Fluent registrations with the same constructor and identifier are still rejected as collisions.
     * Different declarations with the same identifier and in-flight registrations are still rejected.
     * Validation and retention otherwise follow registerFor(). A type without model-bound decorators is rejected.
     */
    registerModelBound(readModelType: Constructor): Promise<void>;

    /**
     * Check if there is a definition for a specific projection identifier.
     * @param projectionId - Identifier of the projection.
     * @returns True if it exists, false if not.
     */
    hasFor(projectionId: ProjectionId | string): boolean;

    /**
     * Check if there is a definition for the projection that maintains a specific read model.
     * @param readModelType - Type of read model to check for.
     * @returns True if it exists, false if not.
     */
    hasForModel(readModelType: Constructor): boolean;

    /**
     * Get the {@link ProjectionId} for the projection that maintains a specific read model.
     * @param readModelType - Type of read model to get for.
     * @returns The {@link ProjectionId} for the read model.
     * @remarks A model-bound projection has no projection type of its own - its read model type is the
     * only handle it has. A declarative projection is only resolvable here when it declares its
     * read model type explicitly (the second argument to the `projection()` decorator); one whose read
     * model is inferred at registration time cannot be resolved before `register()` has run.
     * Explicit runtime projections are resolvable after their registration succeeds.
     */
    getProjectionIdFor(readModelType: Constructor): ProjectionId;

    /**
     * Get the state of a specific projection.
     * @param projectionId - Identifier of the projection to get the state for.
     * @returns The {@link ProjectionState}.
     */
    getStateFor(projectionId: ProjectionId | string): Promise<ProjectionState>;

    /**
     * Get the state of the projection that maintains a specific read model.
     * @param readModelType - Type of read model to get the state for.
     * @returns The {@link ProjectionState}.
     */
    getStateForModel(readModelType: Constructor): Promise<ProjectionState>;

    /**
     * Get any failed partitions for the projection that maintains a specific read model.
     * @param readModelType - Type of read model to get for.
     * @returns Collection of {@link FailedPartition}, if any.
     */
    getFailedPartitionsForModel(readModelType: Constructor): Promise<FailedPartition[]>;

    /**
     * Replay a specific projection by its identifier.
     * @param projectionId - Identifier of the projection to replay.
     * @returns The {@link JobId} of the replay job that was started or resumed.
     */
    replay(projectionId: ProjectionId | string): Promise<JobId>;

    /**
     * Replay the projection that maintains a specific read model.
     * @param readModelType - Type of read model to replay the projection for.
     * @returns The {@link JobId} of the replay job that was started or resumed.
     */
    replayForModel(readModelType: Constructor): Promise<JobId>;

    /**
     * Moves a projection to the tail of its event sequence, skipping every event it has not handled without invoking it.
     * Inspect {@link FastForwardResult.outcome}: a replaying or unavailable projection is not moved.
     * @param projectionId - Identifier of the projection to fast forward.
     * @returns What Chronicle did and where the projection is now.
     */
    fastForward(projectionId: ProjectionId | string): Promise<FastForwardResult>;

    /**
     * Moves the projection that maintains a specific read model to the tail of its event sequence.
     * @param readModelType - Type of read model whose projection to fast forward.
     * @returns What Chronicle did and where the projection is now.
     */
    fastForwardForModel(readModelType: Constructor): Promise<FastForwardResult>;

    /**
     * Waits for projections to catch up with the events they handle as of the call. Each event sequence is checked
     * separately; projections on the same sequence share a snapshot.
     * @param projections - Projection identifiers, declarative projection classes or the read model types their projections maintain.
     * @param options - Timeout and abort options.
     * @returns Whether every projection caught up, and any failed partitions or outstanding projections Chronicle reported.
     * @throws {@link KernelDoesNotSupportCaughtUpWait} when the connected kernel does not support the wait.
     */
    waitTillCaughtUp(projections: Iterable<ProjectionId | string | Constructor>, options?: WaitTillCaughtUpOptions): Promise<ProjectionCaughtUpResult>;

    /**
     * Query a projection declaration against the event log without registering it.
     * @param declaration - The Projection Declaration Language string to query.
     * @param eventSequenceId - Optional event sequence identifier to query. Defaults to `"event-log"`.
     * @returns A {@link ProjectionQueryResult} containing the resulting read model entries.
     * @remarks The declaration may omit the `=> ReadModelType` target - in that case the read model
     * schema is inferred from the events used in the projection. An inferred read model can never be
     * registered as a permanent projection; query-only declarations are exclusively for ad-hoc
     * exploration.
     */
    query(declaration: string, eventSequenceId?: string): Promise<ProjectionQueryResult>;
}
