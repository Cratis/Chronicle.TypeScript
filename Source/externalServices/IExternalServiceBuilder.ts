// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ExternalServiceIdempotency } from './ExternalServiceIdempotency.js';
import type { HttpOperationMethod } from './HttpOperationMethod.js';
import type { IHttpOperationBuilder } from './IHttpOperationBuilder.js';

/**
 * Defines a fluent builder for configuring an external service.
 */
export interface IExternalServiceBuilder {
    /**
     * Configures the service as an HTTP endpoint.
     * @param url - The base URL of the endpoint.
     * @returns The builder for chaining.
     */
    http(url: string): IExternalServiceBuilder;

    /**
     * Configures the service as a gRPC endpoint a capture can call a method on. By default the kernel reads the
     * method's types from the server's gRPC reflection, so the server must have it enabled; a server without it is
     * described by {@link withGrpcDescriptorSet}. Authorization and headers apply as for an HTTP endpoint, the headers
     * being sent as call metadata.
     * @param url - The base URL of the gRPC server, e.g. `https://spectrum.example.com`.
     * @returns The builder for chaining.
     */
    grpc(url: string): IExternalServiceBuilder;

    /**
     * Describes the messages of a gRPC endpoint with a protobuf descriptor set, so the kernel never asks the server for
     * them and the server needs no gRPC reflection. It is a snapshot of the `.proto` the client has: what is registered
     * is what the kernel reads with, so register again when the service changes (a client does on every connection).
     * Building fails for an endpoint that is not gRPC. Needs Chronicle 19.273.
     * @param descriptorSet - A serialized `google.protobuf.FileDescriptorSet` of the service and every file it imports,
     * as `protoc --descriptor_set_out=spectrum.desc --include_imports spectrum.proto` writes it. It cannot be empty.
     * @returns The builder for chaining.
     */
    withGrpcDescriptorSet(descriptorSet: Uint8Array): IExternalServiceBuilder;

    /**
     * Describes the messages of a gRPC endpoint with a descriptor set read from a file. The file is read now, so a
     * missing file fails here and not when the service is registered. See {@link withGrpcDescriptorSet}.
     * @param path - The path of the descriptor set file.
     * @returns The builder for chaining.
     */
    withGrpcDescriptorSetFile(path: string): IExternalServiceBuilder;

    /**
     * Has the kernel ask the gRPC server for its messages through server reflection. That is the default; this undoes
     * {@link withGrpcDescriptorSet}.
     * @returns The builder for chaining.
     */
    withGrpcReflection(): IExternalServiceBuilder;

    /**
     * Configures basic authentication for an HTTP endpoint.
     * @param username - The username.
     * @param password - The password.
     * @returns The builder for chaining.
     */
    withBasicAuth(username: string, password: string): IExternalServiceBuilder;

    /**
     * Configures bearer token authentication for an HTTP endpoint.
     * @param token - The bearer token.
     * @returns The builder for chaining.
     */
    withBearerToken(token: string): IExternalServiceBuilder;

    /**
     * Configures OAuth authentication for an HTTP endpoint.
     * @param authority - The OAuth authority.
     * @param clientId - The OAuth client id.
     * @param clientSecret - The OAuth client secret.
     * @param scope - Optional space-delimited OAuth scope.
     * @returns The builder for chaining.
     */
    withOAuth(authority: string, clientId: string, clientSecret: string, scope?: string): IExternalServiceBuilder;

    /**
     * Has the kernel authorize with its own Microsoft Entra managed identity: it acquires a token for the scope and sends
     * it as a bearer token, so no credential is part of the registration. For an HTTP or gRPC endpoint; it replaces any
     * other authorization of the service. The operator must have approved the scope in the kernel's configuration.
     * @param scope - The scope to acquire the token for, e.g. `api://<application-id>/.default`.
     * @param clientId - The client id of a user-assigned managed identity; omit it for the system-assigned identity.
     * @returns The builder for chaining.
     */
    withManagedIdentity(scope: string, clientId?: string): IExternalServiceBuilder;

    /**
     * Adds a header to send with every HTTP request.
     * @param key - The header key.
     * @param value - The header value.
     * @returns The builder for chaining.
     */
    withHeader(key: string, value: string): IExternalServiceBuilder;

    /**
     * Configures the service as a Microsoft SQL Server database endpoint.
     * @param host - The database host.
     * @param database - The database name.
     * @param username - The username used to connect.
     * @param password - The password used to connect.
     * @param port - The database port. Leave as 0 to use the provider default.
     * @returns The builder for chaining.
     */
    msSql(host: string, database: string, username: string, password: string, port?: number): IExternalServiceBuilder;

    /**
     * Configures the service as a PostgreSQL database endpoint.
     * @param host - The database host.
     * @param database - The database name.
     * @param username - The username used to connect.
     * @param password - The password used to connect.
     * @param port - The database port. Leave as 0 to use the provider default.
     * @returns The builder for chaining.
     */
    postgreSql(host: string, database: string, username: string, password: string, port?: number): IExternalServiceBuilder;

    /**
     * Adds a provider-specific option to a database endpoint's connection options.
     * @param key - The option key.
     * @param value - The option value.
     * @returns The builder for chaining.
     */
    withOption(key: string, value: string): IExternalServiceBuilder;

    /**
     * Allows Chronicle to write to this service. Without it the service is read-only, which is what a capture needs; a
     * read model or reducer stored in the service (see `@externalServiceSink`) requires it.
     * @returns The builder for chaining.
     */
    allowWrites(): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that creates or replaces an instance. Only valid on an HTTP endpoint.
     * @param name - The name of the operation, which a sink refers to.
     * @param method - The HTTP method, e.g. `PUT`.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers and body.
     * @returns The builder for chaining.
     */
    httpUpsert(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that removes an instance. Without one, removals are refused. Only valid on an HTTP endpoint.
     * @param name - The name of the operation.
     * @param method - The HTTP method, e.g. `DELETE`.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers and body.
     * @returns The builder for chaining.
     */
    httpRemove(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that reads an instance back, so the previous state is available. Only valid on an HTTP endpoint.
     * @param name - The name of the operation.
     * @param method - The HTTP method, e.g. `GET`.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers and body.
     * @returns The builder for chaining.
     */
    httpRead(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that creates or replaces an instance with a PUT, which is idempotent unless
     * `notIdempotent()` says otherwise.
     * @param name - The name of the operation, which a sink refers to.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers, body and idempotency.
     * @returns The builder for chaining.
     */
    httpPutUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that creates or replaces an instance with a POST, which is not idempotent unless
     * `idempotent()` says the service honors the idempotency key.
     * @param name - The name of the operation, which a sink refers to.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers, body and idempotency.
     * @returns The builder for chaining.
     */
    httpPostUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that creates or changes an instance with a PATCH, which is not idempotent unless
     * `idempotent()` says so.
     * @param name - The name of the operation, which a sink refers to.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers, body and idempotency.
     * @returns The builder for chaining.
     */
    httpPatchUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that removes an instance with a DELETE, which is idempotent unless `notIdempotent()`
     * says otherwise.
     * @param name - The name of the operation.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers, body and idempotency.
     * @returns The builder for chaining.
     */
    httpDeleteRemove(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that removes an instance with a POST, which is not idempotent unless `idempotent()` says so.
     * @param name - The name of the operation.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers, body and idempotency.
     * @returns The builder for chaining.
     */
    httpPostRemove(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that reads an instance back with a GET. A read is always safe to repeat.
     * @param name - The name of the operation.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers and body.
     * @returns The builder for chaining.
     */
    httpGetRead(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares an HTTP operation that reads an instance back with a POST. A read is always safe to repeat.
     * @param name - The name of the operation.
     * @param route - The route relative to the base URL, with `{key}` where the key of the instance goes.
     * @param configure - Optional configuration of headers and body.
     * @returns The builder for chaining.
     */
    httpPostRead(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder;

    /**
     * Declares a unary gRPC operation that creates or replaces an instance, stating whether repeating it is safe. There
     * is no default for a gRPC write: a method has no verb to say it. Only valid on a gRPC endpoint.
     * @param name - The name of the operation, which a sink refers to.
     * @param method - The method as `package.Service/Method`.
     * @param keyField - The request field that carries the key of the instance.
     * @param idempotency - Whether repeating the call leaves the same result; a replay can only go through idempotent writes.
     * @param bodyField - The request field that carries the read model. Empty means the read model is the request message.
     * @returns The builder for chaining.
     */
    grpcUpsert(name: string, method: string, keyField: string, idempotency: ExternalServiceIdempotency, bodyField?: string): IExternalServiceBuilder;

    /**
     * Declares a unary gRPC operation that creates or replaces an instance, without stating whether repeating it is safe.
     * A gRPC write that is not stated is treated as not idempotent.
     * @param name - The name of the operation, which a sink refers to.
     * @param method - The method as `package.Service/Method`.
     * @param keyField - The request field that carries the key of the instance.
     * @param bodyField - The request field that carries the read model. Empty means the read model is the request message.
     * @returns The builder for chaining.
     * @deprecated State the idempotency: `grpcUpsert(name, method, keyField, 'idempotent' | 'notIdempotent', bodyField)`.
     */
    grpcUpsert(name: string, method: string, keyField: string, bodyField?: string): IExternalServiceBuilder;

    /**
     * Declares a unary gRPC operation that removes an instance, stating whether repeating it is safe. Without one,
     * removals are refused. Only valid on a gRPC endpoint.
     * @param name - The name of the operation.
     * @param method - The method as `package.Service/Method`.
     * @param keyField - The request field that carries the key of the instance.
     * @param idempotency - Whether repeating the call leaves the same result; a replay can only go through idempotent writes.
     * @returns The builder for chaining.
     */
    grpcRemove(name: string, method: string, keyField: string, idempotency: ExternalServiceIdempotency): IExternalServiceBuilder;

    /**
     * Declares a unary gRPC operation that removes an instance, without stating whether repeating it is safe. A gRPC
     * write that is not stated is treated as not idempotent.
     * @param name - The name of the operation.
     * @param method - The method as `package.Service/Method`.
     * @param keyField - The request field that carries the key of the instance.
     * @returns The builder for chaining.
     * @deprecated State the idempotency: `grpcRemove(name, method, keyField, 'idempotent' | 'notIdempotent')`.
     */
    grpcRemove(name: string, method: string, keyField: string): IExternalServiceBuilder;

    /**
     * Declares a unary gRPC operation that reads an instance back, so the previous state is available. Only valid on a gRPC endpoint.
     * @param name - The name of the operation.
     * @param method - The method as `package.Service/Method`.
     * @param keyField - The request field that carries the key of the instance.
     * @returns The builder for chaining.
     */
    grpcRead(name: string, method: string, keyField: string): IExternalServiceBuilder;
}
