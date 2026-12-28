// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Defines a fluent builder for the details of an HTTP external service operation.
 */
export interface IHttpOperationBuilder {
    /**
     * Adds a header to send with this operation, on top of the headers of the service.
     * @param key - The header key.
     * @param value - The header value.
     * @returns The builder for chaining.
     */
    withHeader(key: string, value: string): IHttpOperationBuilder;

    /**
     * Sends the operation without a request body. By default the read model is the body.
     * @returns The builder for chaining.
     */
    withoutBody(): IHttpOperationBuilder;
}
