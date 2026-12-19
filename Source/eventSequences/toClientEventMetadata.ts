// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    IdentityResolution as WireIdentityResolution,
    InitiatorType as WireInitiatorType,
    type EventMetadataResponse,
    type ResolvedIdentity as WireResolvedIdentity
} from '@cratis/chronicle.contracts';
import { fromContractsGuid } from '../connection/Guid.js';
import { Tag } from '../events/Tag.js';
import type { EventMetadata } from './EventMetadata.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import { IdentityResolution } from './IdentityResolution.js';
import { InitiatorType } from './InitiatorType.js';
import type { ResolvedIdentity } from './ResolvedIdentity.js';

const identityResolutions: Partial<Record<WireIdentityResolution, IdentityResolution>> = {
    [WireIdentityResolution.Resolved]: IdentityResolution.resolved,
    [WireIdentityResolution.NameUnavailable]: IdentityResolution.nameUnavailable,
    [WireIdentityResolution.Missing]: IdentityResolution.missing,
    [WireIdentityResolution.NotSet]: IdentityResolution.notSet,
    [WireIdentityResolution.IDENTITY_RESOLUTION_System]: IdentityResolution.system
};

const initiatorTypes: Partial<Record<WireInitiatorType, InitiatorType>> = {
    [WireInitiatorType.User]: InitiatorType.user,
    [WireInitiatorType.Agent]: InitiatorType.agent,
    [WireInitiatorType.INITIATOR_TYPE_System]: InitiatorType.system
};

/** Maps only the fields provided by the metadata RPC. */
export function toClientEventMetadata(entry: EventMetadataResponse): EventMetadata {
    return {
        sequenceNumber: new EventSequenceNumber(entry.SequenceNumber),
        eventTypeId: entry.EventTypeId,
        eventSourceType: entry.EventSourceType,
        eventSourceId: entry.EventSourceId,
        eventStreamType: entry.EventStreamType,
        eventStreamId: entry.EventStreamId,
        occurred: new Date(entry.Occurred?.Value ?? ''),
        correlationId: fromContractsGuid(entry.CorrelationId).toString(),
        causation: entry.Causation.map(cause => ({
            type: cause.Type,
            occurred: cause.Occurred ? new Date(cause.Occurred.Value) : undefined,
            properties: { ...cause.Properties }
        })),
        causedBy: toResolvedIdentity(entry.CausedBy),
        initiatorType: initiatorTypes[entry.InitiatorType] ?? InitiatorType.unknown,
        tags: entry.Tags.map(tag => new Tag(tag)),
        subject: entry.Subject,
        eventSourceName: entry.EventSourceName
    };
}

function toResolvedIdentity(identity?: WireResolvedIdentity): ResolvedIdentity {
    return {
        subject: identity?.Subject ?? '',
        name: identity?.Name ?? '',
        userName: identity?.UserName ?? '',
        resolution: identity ? identityResolutions[identity.Resolution] ?? IdentityResolution.notSet : IdentityResolution.notSet,
        ...(identity?.OnBehalfOf ? { onBehalfOf: toResolvedIdentity(identity.OnBehalfOf) } : {})
    };
}
