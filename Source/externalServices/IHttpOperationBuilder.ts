// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Defines a fluent builder for the details of an HTTP external service operation.
 */
export interface IHttpOperationBuilder {
    /**
     * States that repeating the operation leaves the same result: the service honors the `Idempotency-Key` Chronicle
     * sends, or the write is naturally repeatable. This overrides what the verb implies, such as for a POST. A replay
     * can only go through idempotent writes.
     * @returns The builder for chaining.
     */
    idempotent(): IHttpOperationBuilder;

    /**
     * States that repeating the operation can change the result again, such as a PUT that appends. This overrides what
     * the verb implies.
     * @returns The builder for chaining.
     */
    notIdempotent(): IHttpOperationBuilder;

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

    /**
     * Sends a JSON Patch (RFC 6902) of what differs between the state the service holds and the desired state, over the
     * top level properties, instead of the read model. Use it with a verb such as PATCH.
     * @returns The builder for chaining.
     */
    withPatchBody(): IHttpOperationBuilder;

    /**
     * Sends a JSON Merge Patch (RFC 7386) of what differs between the state the service holds and the desired state.
     * @returns The builder for chaining.
     */
    withMergePatchBody(): IHttpOperationBuilder;

    /**
     * Sends a read model property under another name in the request body.
     * @param serviceName - The property name the service expects.
     * @param readModelProperty - The read model property to send.
     * @returns The builder for chaining.
     */
    renameProperty(serviceName: string, readModelProperty: string): IHttpOperationBuilder;

    /**
     * Leaves a read model property out of the request body, such as one the service owns.
     * @param readModelProperty - The read model property to leave out.
     * @returns The builder for chaining.
     */
    omitProperty(readModelProperty: string): IHttpOperationBuilder;

    /**
     * Adds a property with a fixed value to the request body.
     * @param serviceName - The property name the service expects.
     * @param value - The value.
     * @returns The builder for chaining.
     */
    withValue(serviceName: string, value: string): IHttpOperationBuilder;

    /**
     * Adds a header whose value the kernel takes from a stored secret (see `eventStore.secrets`) when the request is
     * built, so the credential is neither part of the registration nor recorded in an event. Registering the service is
     * refused when a plain secret name is not stored in any scope the event store sees.
     * @param header - The header name.
     * @param secretName - The name of the stored secret. `{key}` is the key of the instance, so
     * `customer-{key}-token` is a secret per instance; a part of a composite key works the same way.
     * @returns The builder for chaining.
     */
    withSecretHeader(header: string, secretName: string): IHttpOperationBuilder;

    /**
     * Adds a body property whose value the kernel takes from a stored secret when the request is built. Only for an
     * operation that has a body.
     * @param serviceName - The property name the service expects.
     * @param secretName - The name of the stored secret; `{key}` is allowed as for {@link withSecretHeader}.
     * @returns The builder for chaining.
     */
    withSecretValue(serviceName: string, secretName: string): IHttpOperationBuilder;

    /**
     * Says where in the response the instance is, or the list that holds it, as a dot separated path such as `items`.
     * @param path - The path.
     * @returns The builder for chaining.
     */
    selectFromResponse(path: string): IHttpOperationBuilder;

    /**
     * Picks the instance out of a list in the response: the item whose property equals the value, which is text or a
     * placeholder such as `{member}` for a part of the key. When no item matches the instance is absent.
     * @param responseProperty - The property of the response items.
     * @param valueOrPlaceholder - The value or placeholder to match.
     * @returns The builder for chaining.
     */
    matchResponse(responseProperty: string, valueOrPlaceholder: string): IHttpOperationBuilder;
}
