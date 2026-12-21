// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type {
    FederationDirection as ContractsFederationDirection,
    FederationSubjectLinkResponse
} from '@cratis/chronicle.contracts';
import { ensureQuerySuccess } from '../connection/callResults.js';
import type { FederationCallOptions } from './FederationCallOptions.js';
import type { FederationDirection } from './FederationDirection.js';
import type { FederationLinkInformation } from './FederationLinkInformation.js';
import type { FederationPolicyEntry } from './FederationPolicyEntry.js';
import type { FederationPolicyInformation } from './FederationPolicyInformation.js';
import type { FederationPolicyStatus } from './FederationPolicyStatus.js';
import { callFederation, type FederationServiceProvider } from './FederationService.js';
import type { IFederationPolicies } from './IFederationPolicies.js';
import { toDate } from './toDate.js';

/** Hosted federation policy and link operations on a connected kernel. */
export class FederationPolicies implements IFederationPolicies {
    constructor(private readonly _service: FederationServiceProvider) {}

    /** @inheritdoc */
    async set(subject: string, entry: FederationPolicyEntry, options?: FederationCallOptions): Promise<void> {
        await callFederation('set federation policy', this._service, options, (service, callOptions) =>
            service.setFederationPolicy({
                Subject: subject,
                Direction: entry.direction as number as ContractsFederationDirection,
                EventStore: entry.eventStore,
                Namespace: entry.namespace,
                AllPublic: entry.allPublic,
                EventTypes: [...entry.eventTypes]
            }, callOptions));
    }

    /** @inheritdoc */
    async suspend(subject: string, options?: FederationCallOptions): Promise<void> {
        await callFederation('suspend federation policy', this._service, options, (service, callOptions) =>
            service.suspendFederationPolicy({ Subject: subject }, callOptions));
    }

    /** @inheritdoc */
    async resume(subject: string, options?: FederationCallOptions): Promise<void> {
        await callFederation('resume federation policy', this._service, options, (service, callOptions) =>
            service.resumeFederationPolicy({ Subject: subject }, callOptions));
    }

    /** @inheritdoc */
    async revoke(subject: string, options?: FederationCallOptions): Promise<void> {
        await callFederation('revoke federation policy', this._service, options, (service, callOptions) =>
            service.revokeFederationPolicy({ Subject: subject }, callOptions));
    }

    /** @inheritdoc */
    async revokeDirection(subject: string, direction: FederationDirection, options?: FederationCallOptions): Promise<void> {
        await callFederation('revoke federation policy direction', this._service, options, (service, callOptions) =>
            service.revokeFederationPolicyDirection({ Subject: subject, Direction: direction as number as ContractsFederationDirection }, callOptions));
    }

    /** @inheritdoc */
    async getPolicies(options?: FederationCallOptions): Promise<FederationPolicyInformation[]> {
        const operation = 'get federation policies';
        const result = await callFederation(operation, this._service, options, (service, callOptions) => service.allPolicies({}, callOptions));
        return ensureQuerySuccess(operation, result).map(policy => ({
            subject: policy.Subject,
            status: policy.Status as number as FederationPolicyStatus,
            entries: policy.Entries.map(entry => ({
                direction: entry.Direction as number as FederationDirection,
                eventStore: entry.EventStore,
                namespace: entry.Namespace,
                allPublic: entry.AllPublic,
                eventTypes: [...entry.EventTypes]
            })),
            changedBy: policy.ChangedBy
        }));
    }

    /** @inheritdoc */
    async getLinks(options?: FederationCallOptions): Promise<FederationLinkInformation[]> {
        const operation = 'get federation links';
        const result = await callFederation(operation, this._service, options, (service, callOptions) => service.allSubjectLinks({}, callOptions));
        return ensureQuerySuccess(operation, result).map(toLinkInformation);
    }

    /** @inheritdoc */
    async getLink(subject: string, options?: FederationCallOptions): Promise<FederationLinkInformation | undefined> {
        return (await this.getLinks(options)).find(link => link.subject === subject);
    }
}

function toLinkInformation(link: FederationSubjectLinkResponse): FederationLinkInformation {
    return {
        subject: link.Subject,
        connected: link.Connected,
        lastActivity: toDate(link.LastActivity),
        outbound: {
            lastActivity: toDate(link.OutboundLastPull),
            events: link.OutboundEvents,
            bytes: link.OutboundBytes,
            lag: undefined
        },
        inbound: {
            lastActivity: toDate(link.InboundLastReceived),
            events: link.InboundEvents,
            bytes: link.InboundBytes,
            lag: link.InboundState ? link.InboundLag : undefined
        },
        throttled: link.OutboundThrottled,
        inboundState: link.InboundState,
        lastError: link.LastError ?? ''
    };
}
