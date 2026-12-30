// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { type ExternalServiceOperation, ExternalServiceOperationBody, ExternalServiceOperationIdempotency, type ExternalServiceOperationRole } from '@cratis/chronicle.contracts';
import type { HttpOperationMethod } from './HttpOperationMethod.js';
import type { IHttpOperationBuilder } from './IHttpOperationBuilder.js';

/**
 * Implements {@link IHttpOperationBuilder}.
 */
export class HttpOperationBuilder implements IHttpOperationBuilder {
    private readonly _headers = new Map<string, string>();
    private _body = ExternalServiceOperationBody.ReadModel;
    private readonly _bodyMap = new Map<string, string>();
    private readonly _bodyOmit: string[] = [];
    private readonly _bodyValues = new Map<string, string>();
    private readonly _headerSecrets = new Map<string, string>();
    private readonly _bodySecrets = new Map<string, string>();
    private _idempotency = ExternalServiceOperationIdempotency.Unspecified;
    private _responsePath = '';
    private readonly _responseMatch = new Map<string, string>();

    /**
     * Creates a new {@link HttpOperationBuilder}.
     * @param _role - The role of the operation.
     * @param _method - The HTTP method.
     * @param _route - The route relative to the base URL, with `{key}`, or a placeholder such as `{group}` for a part of a composite key, where the key goes.
     */
    constructor(
        private readonly _role: ExternalServiceOperationRole,
        private readonly _method: HttpOperationMethod,
        private readonly _route: string
    ) {}

    /** @inheritdoc */
    idempotent(): IHttpOperationBuilder {
        this._idempotency = ExternalServiceOperationIdempotency.Idempotent;
        return this;
    }

    /** @inheritdoc */
    notIdempotent(): IHttpOperationBuilder {
        this._idempotency = ExternalServiceOperationIdempotency.NotIdempotent;
        return this;
    }

    /** @inheritdoc */
    withHeader(key: string, value: string): IHttpOperationBuilder {
        this._headers.set(key, value);
        return this;
    }

    /** @inheritdoc */
    withoutBody(): IHttpOperationBuilder {
        this._body = ExternalServiceOperationBody.Empty;
        return this;
    }

    /** @inheritdoc */
    withPatchBody(): IHttpOperationBuilder {
        this._body = ExternalServiceOperationBody.Patch;
        return this;
    }

    /** @inheritdoc */
    withMergePatchBody(): IHttpOperationBuilder {
        this._body = ExternalServiceOperationBody.MergePatch;
        return this;
    }

    /** @inheritdoc */
    renameProperty(serviceName: string, readModelProperty: string): IHttpOperationBuilder {
        this._bodyMap.set(serviceName, readModelProperty);
        return this;
    }

    /** @inheritdoc */
    omitProperty(readModelProperty: string): IHttpOperationBuilder {
        this._bodyOmit.push(readModelProperty);
        return this;
    }

    /** @inheritdoc */
    withValue(serviceName: string, value: string): IHttpOperationBuilder {
        this._bodyValues.set(serviceName, value);
        return this;
    }

    /** @inheritdoc */
    withSecretHeader(header: string, secretName: string): IHttpOperationBuilder {
        requireText(header, 'header');
        requireText(secretName, 'secret name');
        this._headerSecrets.set(header, secretName);
        return this;
    }

    /** @inheritdoc */
    withSecretValue(serviceName: string, secretName: string): IHttpOperationBuilder {
        requireText(serviceName, 'property name');
        requireText(secretName, 'secret name');
        this._bodySecrets.set(serviceName, secretName);
        return this;
    }

    /** @inheritdoc */
    selectFromResponse(path: string): IHttpOperationBuilder {
        this._responsePath = path;
        return this;
    }

    /** @inheritdoc */
    matchResponse(responseProperty: string, valueOrPlaceholder: string): IHttpOperationBuilder {
        this._responseMatch.set(responseProperty, valueOrPlaceholder);
        return this;
    }

    /**
     * Builds the operation.
     * @returns The wire operation.
     */
    build(): ExternalServiceOperation {
        return {
            Role: this._role,
            Method: this._method,
            Route: this._route,
            Headers: Object.fromEntries(this._headers),
            Body: this._body,
            KeyField: '',
            BodyField: '',
            HeaderValuesSet: {},
            BodyMap: Object.fromEntries(this._bodyMap),
            BodyOmit: [...this._bodyOmit],
            BodyValues: Object.fromEntries(this._bodyValues),
            ResponsePath: this._responsePath,
            ResponseMatch: Object.fromEntries(this._responseMatch),
            Idempotency: this._idempotency,
            HeaderSecrets: Object.fromEntries(this._headerSecrets),
            BodySecrets: Object.fromEntries(this._bodySecrets)
        };
    }
}

function requireText(value: string, what: string): void {
    if (value.trim().length === 0) {
        throw new Error(`The ${what} of an external service operation cannot be empty.`);
    }
}
