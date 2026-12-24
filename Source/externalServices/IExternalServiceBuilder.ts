// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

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
}
