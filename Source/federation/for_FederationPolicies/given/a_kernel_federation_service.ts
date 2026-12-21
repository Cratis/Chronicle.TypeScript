// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type {
    CreateFederationEnrollmentResponse,
    FederationEnrollmentResponse,
    FederationEnrollmentStatusResponse,
    FederationIssuedCertificateResponse,
    FederationPolicyResponse,
    FederationSubjectLinkResponse,
    RedeemFederationEnrollmentResponse
} from '@cratis/chronicle.contracts';

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined };

/** A federation service that records calls and responds with the configured kernel data. */
export class a_kernel_federation_service {
    readonly calls: { operation: string; request: unknown }[] = [];
    created?: CreateFederationEnrollmentResponse;
    redeemed?: RedeemFederationEnrollmentResponse;
    enrollments: FederationEnrollmentResponse[] = [];
    certificates: FederationIssuedCertificateResponse[] = [];
    status?: FederationEnrollmentStatusResponse;
    policies: FederationPolicyResponse[] = [];
    links: FederationSubjectLinkResponse[] = [];
    refused = false;

    readonly service = {
        createFederationEnrollment: async (request: unknown) => this.answer('createFederationEnrollment', request, { Response: this.created }),
        revokeFederationEnrollment: async (request: unknown) => this.answer('revokeFederationEnrollment', request, {}),
        redeemFederationEnrollment: async (request: unknown) => this.answer('redeemFederationEnrollment', request, { Response: this.redeemed }),
        allEnrollments: async (request: unknown) => this.answer('allEnrollments', request, { Data: this.enrollments }),
        allIssuedCertificates: async (request: unknown) => this.answer('allIssuedCertificates', request, { Data: this.certificates }),
        currentEnrollmentStatus: async (request: unknown) => this.answer('currentEnrollmentStatus', request, { Data: this.status }),
        setFederationPolicy: async (request: unknown) => this.answer('setFederationPolicy', request, {}),
        suspendFederationPolicy: async (request: unknown) => this.answer('suspendFederationPolicy', request, {}),
        resumeFederationPolicy: async (request: unknown) => this.answer('resumeFederationPolicy', request, {}),
        revokeFederationPolicy: async (request: unknown) => this.answer('revokeFederationPolicy', request, {}),
        revokeFederationPolicyDirection: async (request: unknown) => this.answer('revokeFederationPolicyDirection', request, {}),
        allPolicies: async (request: unknown) => this.answer('allPolicies', request, { Data: this.policies }),
        allSubjectLinks: async (request: unknown) => this.answer('allSubjectLinks', request, { Data: this.links })
    };

    private answer<T>(operation: string, request: unknown, result: T) {
        this.calls.push({ operation, request });
        return { ...succeeded, ...result, ExceptionMessages: this.refused ? ['Subject is unknown'] : [] };
    }
}
