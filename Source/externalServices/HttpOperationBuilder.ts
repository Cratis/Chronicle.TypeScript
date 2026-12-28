// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { type ExternalServiceOperation, ExternalServiceOperationBody, type ExternalServiceOperationRole } from '@cratis/chronicle.contracts';
import type { HttpOperationMethod } from './HttpOperationMethod.js';
import type { IHttpOperationBuilder } from './IHttpOperationBuilder.js';

/**
 * Implements {@link IHttpOperationBuilder}.
 */
export class HttpOperationBuilder implements IHttpOperationBuilder {
    private readonly _headers = new Map<string, string>();
    private _withoutBody = false;

    /**
     * Creates a new {@link HttpOperationBuilder}.
     * @param _role - The role of the operation.
     * @param _method - The HTTP method.
     * @param _route - The route relative to the base URL, with `{key}` where the key goes.
     */
    constructor(
        private readonly _role: ExternalServiceOperationRole,
        private readonly _method: HttpOperationMethod,
        private readonly _route: string
    ) {}

    /** @inheritdoc */
    withHeader(key: string, value: string): IHttpOperationBuilder {
        this._headers.set(key, value);
        return this;
    }

    /** @inheritdoc */
    withoutBody(): IHttpOperationBuilder {
        this._withoutBody = true;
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
            Body: this._withoutBody ? ExternalServiceOperationBody.Empty : ExternalServiceOperationBody.ReadModel,
            KeyField: '',
            BodyField: ''
        };
    }
}
