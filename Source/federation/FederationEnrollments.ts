// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ensureCommandResponse, ensureQuerySuccess } from '../connection/callResults.js';
import type { FederationCallOptions } from './FederationCallOptions.js';
import type { FederationCertificateInformation } from './FederationCertificateInformation.js';
import type { FederationDialOptions } from './FederationDialOptions.js';
import { FederationEnrollmentCode } from './FederationEnrollmentCode.js';
import type { FederationEnrollmentInformation } from './FederationEnrollmentInformation.js';
import type { FederationEnrollmentStatus } from './FederationEnrollmentStatus.js';
import type { FederationRedemption } from './FederationRedemption.js';
import { callFederation, type FederationServiceProvider } from './FederationService.js';
import type { IFederationEnrollments } from './IFederationEnrollments.js';
import { toDate } from './toDate.js';

/** Hosted federation enrollment operations on a connected kernel. */
export class FederationEnrollments implements IFederationEnrollments {
    constructor(private readonly _service: FederationServiceProvider) {}

    /** @inheritdoc */
    async create(subject: string, instance?: string, options?: FederationCallOptions): Promise<FederationEnrollmentCode> {
        const operation = 'create federation enrollment';
        const result = await callFederation(operation, this._service, options, (service, callOptions) =>
            service.createFederationEnrollment({ Subject: subject, Instance: instance ?? '' }, callOptions));
        const enrollment = ensureCommandResponse(operation, result);
        return new FederationEnrollmentCode(enrollment.Id, enrollment.Code, toDate(enrollment.ExpiresAt)!);
    }

    /** @inheritdoc */
    async revoke(enrollmentId: string, options?: FederationCallOptions): Promise<void> {
        await callFederation('revoke federation enrollment', this._service, options, (service, callOptions) =>
            service.revokeFederationEnrollment({ Id: enrollmentId }, callOptions));
    }

    /** @inheritdoc */
    async redeem(code: string, options?: FederationCallOptions): Promise<FederationRedemption> {
        const operation = 'redeem federation enrollment';
        const result = await callFederation(operation, this._service, options, (service, callOptions) =>
            service.redeemFederationEnrollment({ Code: code }, callOptions));
        const redemption = ensureCommandResponse(operation, result);
        return {
            identity: redemption.Identity,
            serial: redemption.Serial,
            notAfter: toDate(redemption.NotAfter)!,
            endpoint: redemption.Endpoint,
            alreadyEnrolled: redemption.AlreadyEnrolled
        };
    }

    /** @inheritdoc */
    async configureDial(eventStore: string, logicalSource: string, options?: FederationDialOptions): Promise<void> {
        const { namespace = 'Default', serve = true, serveEventTypes = [] } = options ?? {};
        await callFederation('configure federation dial', this._service, options, (service, callOptions) =>
            service.configureFederationDial({
                EventStore: eventStore,
                Namespace: namespace,
                LogicalSource: logicalSource,
                Serve: serve,
                ServeEventTypes: [...serveEventTypes]
            }, callOptions));
    }

    /** @inheritdoc */
    async getEnrollments(options?: FederationCallOptions): Promise<FederationEnrollmentInformation[]> {
        const operation = 'get federation enrollments';
        const result = await callFederation(operation, this._service, options, (service, callOptions) => service.allEnrollments({}, callOptions));
        return ensureQuerySuccess(operation, result).map(enrollment => ({
            id: enrollment.Id,
            subject: enrollment.Subject,
            instance: enrollment.Instance,
            createdAt: toDate(enrollment.CreatedAt)!,
            expiresAt: toDate(enrollment.ExpiresAt)!,
            createdBy: enrollment.CreatedBy,
            status: enrollment.Status
        }));
    }

    /** @inheritdoc */
    async getIssuedCertificates(options?: FederationCallOptions): Promise<FederationCertificateInformation[]> {
        const operation = 'get federation issued certificates';
        const result = await callFederation(operation, this._service, options, (service, callOptions) => service.allIssuedCertificates({}, callOptions));
        return ensureQuerySuccess(operation, result).map(certificate => ({
            serial: certificate.Serial,
            enrollmentId: certificate.EnrollmentId,
            subject: certificate.Subject,
            instance: certificate.Instance,
            identity: certificate.Identity,
            notBefore: toDate(certificate.NotBefore)!,
            notAfter: toDate(certificate.NotAfter)!,
            reason: certificate.Reason,
            status: certificate.Status
        }));
    }

    /** @inheritdoc */
    async getStatus(options?: FederationCallOptions): Promise<FederationEnrollmentStatus> {
        const operation = 'get federation enrollment status';
        const result = await callFederation(operation, this._service, options, (service, callOptions) => service.currentEnrollmentStatus({}, callOptions));
        const status = ensureQuerySuccess(operation, result)!;
        return {
            enrolled: status.Enrolled,
            identity: status.Identity,
            serial: status.Serial,
            notAfter: status.Enrolled ? toDate(status.NotAfter) : undefined,
            renewAfter: status.Enrolled ? toDate(status.RenewAfter) : undefined,
            endpoint: status.Endpoint,
            authorityFingerprint: status.AuthorityFingerprint,
            expired: status.Expired,
            connected: status.Enrolled && status.Connected,
            lastExchange: status.Enrolled ? toDate(status.LastExchange) : undefined,
            lastError: status.LastError ?? ''
        };
    }
}
