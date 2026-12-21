// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationClient } from '@cratis/chronicle.contracts';
import { ClientError } from 'nice-grpc-common';
import { CallDeadlineExceeded } from '../connection/CallDeadlineExceeded.js';
import { ensureCommandSuccess, isCallSuccess, type CallResultLike } from '../connection/callResults.js';
import type { FederationCallOptions } from './FederationCallOptions.js';

/** The federation RPCs used by the SDK. */
export type FederationService = Pick<FederationClient,
    'createFederationEnrollment' | 'revokeFederationEnrollment' | 'redeemFederationEnrollment' |
    'configureFederationDial' | 'allEnrollments' | 'allIssuedCertificates' | 'currentEnrollmentStatus' |
    'setFederationPolicy' | 'suspendFederationPolicy' | 'resumeFederationPolicy' |
    'revokeFederationPolicy' | 'revokeFederationPolicyDirection' | 'allPolicies' | 'allSubjectLinks'>;

/** Resolves the federation service of a connected kernel. */
export type FederationServiceProvider = () => Promise<FederationService>;

/** Calls the connected kernel once, without exposing untrusted error details or nested causes. */
export async function callFederation<TResult extends CallResultLike>(
    operation: string,
    provider: FederationServiceProvider,
    options: FederationCallOptions | undefined,
    call: (service: FederationService, options: FederationCallOptions) => Promise<TResult>
): Promise<TResult> {
    const signal = options?.signal;
    if (signal?.aborted) throw aborted();
    // Connection errors (credentials, compatibility, disposal) are raised by the client itself and pass through unchanged.
    const service = await provider();
    const result = await call(service, { signal }).catch((error: unknown) => {
        throw safeTransportError(operation, error, signal);
    });
    if (!isCallSuccess(result)) ensureCommandSuccess(operation, safeFailure(result));
    return result;
}

function aborted(): DOMException {
    return new DOMException('The federation call was aborted.', 'AbortError');
}

function safeTransportError(operation: string, error: unknown, signal?: AbortSignal): Error {
    if (signal?.aborted) return aborted();
    if (!(error instanceof ClientError)) return new Error(`Could not ${operation}.`);
    const safeError = new ClientError(error.path, error.code, 'Federation RPC failed');
    return error instanceof CallDeadlineExceeded ? new CallDeadlineExceeded(error.method, error.deadline, safeError) : safeError;
}

function safeFailure(result: CallResultLike): CallResultLike {
    // Failure envelopes can echo credential material. Preserve only known public reasons.
    const unknownSubject = result.ExceptionMessages?.includes('Subject is unknown');
    const reason = result.IsAuthorized === false || result.AuthorizationFailureReason ? 'Not authorized'
        : unknownSubject ? 'Subject is unknown'
        : result.ValidationResults?.length ? 'Invalid request'
        : 'Kernel rejected the federation operation';
    return { IsAuthorized: result.IsAuthorized, ValidationResults: [], ExceptionMessages: [reason] };
}
