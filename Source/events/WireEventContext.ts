// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { AppendedEventResponse } from '@cratis/chronicle.contracts';

/** Shared metadata shape; generated services use distinct observation-state enum types. */
export type WireEventContext = Omit<NonNullable<AppendedEventResponse['Context']>, 'ObservationState' | 'Rehearsal' | 'BranchName' | 'BranchId'> & {
    /** Numeric wire value shared by the generated observation-state enums. */
    ObservationState: number;
    /** Original appended generation, absent in older read responses and zero when unknown. */
    AppendedGeneration?: number;
    /** The registered event source name; empty or absent when the event was not appended through a definition. */
    EventSource?: string;
    /** Store metadata is carried by observer deliveries, but not every read response. */
    EventStore?: string;
    /** Namespace metadata is carried by observer deliveries, but not every read response. */
    Namespace?: string;
    /** The rehearsal the event was appended in; empty or absent for production and older kernels. */
    Rehearsal?: string;
    /** The branch the event was appended in, as observer deliveries carry it; absent outside a branch. */
    Branch?: { Name: string; Id: string };
    /** The name of the branch the event was appended in, as event sequence reads carry it; empty outside a branch. */
    BranchName?: string;
    /** The identifier of the branch the event was appended in, as event sequence reads carry it; empty outside a branch. */
    BranchId?: string;
};
