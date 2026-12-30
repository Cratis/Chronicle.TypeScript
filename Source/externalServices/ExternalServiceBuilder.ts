// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { readFileSync } from 'node:fs';
import {
    type ExternalServiceDefinition,
    type ExternalServiceEndpoint,
    ExternalServiceOperationBody,
    ExternalServiceOperationIdempotency,
    ExternalServiceOperationRole,
    type ExternalServiceOperation,
    ExternalServiceEndpointType,
    GrpcSchemaSource,
    type ManagedIdentityAuthorization,
    type OneOfBasicAuthorizationBearerTokenAuthorizationOAuthAuthorization
} from '@cratis/chronicle.contracts';
import type { DatabaseSettings } from './DatabaseSettings.js';
import { HttpOperationBuilder } from './HttpOperationBuilder.js';
import type { ExternalServiceIdempotency } from './ExternalServiceIdempotency.js';
import type { HttpOperationMethod } from './HttpOperationMethod.js';
import type { IHttpOperationBuilder } from './IHttpOperationBuilder.js';
import { IExternalServiceBuilder } from './IExternalServiceBuilder.js';

// The contracts this client is built against may predate the gRPC endpoint type. Protobuf keeps an enum number it does not
// name, so the type is spelled by its number, which is what ExternalServiceEndpointType.Grpc is in newer contracts.
const grpcEndpointType = 3 as ExternalServiceEndpointType;

/**
 * Implements {@link IExternalServiceBuilder}.
 */
export class ExternalServiceBuilder implements IExternalServiceBuilder {
    private readonly _headers = new Map<string, string>();
    private readonly _options = new Map<string, string>();
    private _type = ExternalServiceEndpointType.Http;
    private _url = '';
    private _authorization: OneOfBasicAuthorizationBearerTokenAuthorizationOAuthAuthorization | undefined;
    private _managedIdentity: ManagedIdentityAuthorization | undefined;
    private _host = '';
    private _port = 0;
    private _database = '';
    private _username = '';
    private _password = '';
    private _grpcDescriptorSet: Buffer | undefined;
    private _allowWrites = false;
    private readonly _operations = new Map<string, ExternalServiceOperation>();
    private readonly _httpOperations = new Set<string>();
    private readonly _grpcOperations = new Set<string>();

    /** @inheritdoc */
    http(url: string): IExternalServiceBuilder {
        this._type = ExternalServiceEndpointType.Http;
        this._url = url;
        return this;
    }

    /** @inheritdoc */
    grpc(url: string): IExternalServiceBuilder {
        this._type = grpcEndpointType;
        this._url = url;
        return this;
    }

    /** @inheritdoc */
    withGrpcDescriptorSet(descriptorSet: Uint8Array): IExternalServiceBuilder {
        if (descriptorSet.length === 0) {
            throw new Error('A gRPC descriptor set cannot be empty.');
        }

        this._grpcDescriptorSet = Buffer.from(descriptorSet);
        return this;
    }

    /** @inheritdoc */
    withGrpcDescriptorSetFile(path: string): IExternalServiceBuilder {
        return this.withGrpcDescriptorSet(readFileSync(path));
    }

    /** @inheritdoc */
    withGrpcReflection(): IExternalServiceBuilder {
        this._grpcDescriptorSet = undefined;
        return this;
    }

    /** @inheritdoc */
    withBasicAuth(username: string, password: string): IExternalServiceBuilder {
        this._managedIdentity = undefined;
        this._authorization = {
            Value0: { Username: username, Password: password },
            Value1: undefined,
            Value2: undefined
        };
        return this;
    }

    /** @inheritdoc */
    withBearerToken(token: string): IExternalServiceBuilder {
        this._managedIdentity = undefined;
        this._authorization = {
            Value0: undefined,
            Value1: { Token: token },
            Value2: undefined
        };
        return this;
    }

    /** @inheritdoc */
    withOAuth(authority: string, clientId: string, clientSecret: string, scope?: string): IExternalServiceBuilder {
        this._managedIdentity = undefined;
        this._authorization = {
            Value0: undefined,
            Value1: undefined,
            Value2: { Authority: authority, ClientId: clientId, ClientSecret: clientSecret, Scope: scope ?? '' }
        };
        return this;
    }

    /** @inheritdoc */
    withManagedIdentity(scope: string, clientId?: string): IExternalServiceBuilder {
        requireText(scope, 'managed identity scope');
        this._authorization = undefined;
        this._managedIdentity = { ClientId: clientId ?? '', Scope: scope };
        return this;
    }

    /** @inheritdoc */
    withHeader(key: string, value: string): IExternalServiceBuilder {
        this._headers.set(key, value);
        return this;
    }

    /** @inheritdoc */
    msSql(host: string, database: string, username: string, password: string, port = 0): IExternalServiceBuilder {
        return this.configureDatabase(ExternalServiceEndpointType.MsSql, { host, database, username, password, port });
    }

    /** @inheritdoc */
    postgreSql(host: string, database: string, username: string, password: string, port = 0): IExternalServiceBuilder {
        return this.configureDatabase(ExternalServiceEndpointType.PostgreSql, { host, database, username, password, port });
    }

    /** @inheritdoc */
    allowWrites(): IExternalServiceBuilder {
        this._allowWrites = true;
        return this;
    }

    /** @inheritdoc */
    httpUpsert(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.addHttp(name, ExternalServiceOperationRole.Upsert, method, route, configure);
    }

    /** @inheritdoc */
    httpRemove(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.addHttp(name, ExternalServiceOperationRole.Remove, method, route, configure);
    }

    /** @inheritdoc */
    httpRead(name: string, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.addHttp(name, ExternalServiceOperationRole.Read, method, route, configure);
    }

    /** @inheritdoc */
    httpPutUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpUpsert(name, 'PUT', route, configure);
    }

    /** @inheritdoc */
    httpPostUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpUpsert(name, 'POST', route, configure);
    }

    /** @inheritdoc */
    httpPatchUpsert(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpUpsert(name, 'PATCH', route, configure);
    }

    /** @inheritdoc */
    httpDeleteRemove(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpRemove(name, 'DELETE', route, configure);
    }

    /** @inheritdoc */
    httpPostRemove(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpRemove(name, 'POST', route, configure);
    }

    /** @inheritdoc */
    httpGetRead(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpRead(name, 'GET', route, configure);
    }

    /** @inheritdoc */
    httpPostRead(name: string, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        return this.httpRead(name, 'POST', route, configure);
    }

    /** @inheritdoc */
    grpcUpsert(name: string, method: string, keyField: string, idempotency: ExternalServiceIdempotency, bodyField?: string): IExternalServiceBuilder;
    /** @inheritdoc */
    grpcUpsert(name: string, method: string, keyField: string, bodyField?: string): IExternalServiceBuilder;
    grpcUpsert(name: string, method: string, keyField: string, idempotencyOrBodyField?: string, bodyField?: string): IExternalServiceBuilder {
        if (isIdempotency(idempotencyOrBodyField)) {
            return this.addGrpc(name, ExternalServiceOperationRole.Upsert, method, keyField, bodyField ?? '', idempotencyOrBodyField);
        }

        return this.addGrpc(name, ExternalServiceOperationRole.Upsert, method, keyField, idempotencyOrBodyField ?? '');
    }

    /** @inheritdoc */
    grpcRemove(name: string, method: string, keyField: string, idempotency: ExternalServiceIdempotency): IExternalServiceBuilder;
    /** @inheritdoc */
    grpcRemove(name: string, method: string, keyField: string): IExternalServiceBuilder;
    grpcRemove(name: string, method: string, keyField: string, idempotency?: ExternalServiceIdempotency): IExternalServiceBuilder {
        if (idempotency !== undefined && !isIdempotency(idempotency)) {
            throw new Error(`The idempotency of operation '${name}' must be 'idempotent' or 'notIdempotent'.`);
        }

        return this.addGrpc(name, ExternalServiceOperationRole.Remove, method, keyField, '', idempotency);
    }

    /** @inheritdoc */
    grpcRead(name: string, method: string, keyField: string): IExternalServiceBuilder {
        return this.addGrpc(name, ExternalServiceOperationRole.Read, method, keyField, '');
    }

    /** @inheritdoc */
    withOption(key: string, value: string): IExternalServiceBuilder {
        this._options.set(key, value);
        return this;
    }

    /**
     * Builds the external service definition.
     * @param id - The identifier of the external service.
     * @param name - The human-readable name of the external service.
     * @returns The built external service definition.
     * @throws {Error} A gRPC descriptor set was given to an endpoint that is not gRPC, or an operation does not suit the endpoint.
     */
    build(id: string, name: string): ExternalServiceDefinition {
        if (this._grpcDescriptorSet !== undefined && this._type !== grpcEndpointType) {
            throw new Error(`The external service '${name}' has a gRPC descriptor set, but it is not a gRPC endpoint.`);
        }

        if (this._managedIdentity !== undefined && this._type !== ExternalServiceEndpointType.Http && this._type !== grpcEndpointType) {
            throw new Error(`The external service '${name}' uses a managed identity, which only an HTTP or gRPC endpoint can.`);
        }

        this.validateOperations(name);

        const endpoint: ExternalServiceEndpoint = { Type: this._type, Http: undefined, Database: undefined, Schema: undefined, Writes: undefined };

        if (this._allowWrites || this._operations.size > 0) {
            endpoint.Writes = { AllowWrites: this._allowWrites, Operations: Object.fromEntries(this._operations) };
        }

        if (this._type === ExternalServiceEndpointType.Http || this._type === grpcEndpointType) {
            endpoint.Http = {
                Url: this._url,
                Authorization: this._authorization,
                Headers: Object.fromEntries(this._headers),
                ManagedIdentity: this._managedIdentity
            };

            if (this._grpcDescriptorSet !== undefined) {
                endpoint.Schema = { Source: GrpcSchemaSource.Descriptor, FileDescriptorSet: this._grpcDescriptorSet };
            }
        } else {
            endpoint.Database = {
                Host: this._host,
                Port: this._port,
                Database: this._database,
                Username: this._username,
                Password: this._password,
                Options: Object.fromEntries(this._options)
            };
        }

        return {
            Id: id,
            Name: name,
            Endpoint: endpoint
        };
    }

    private addHttp(name: string, role: ExternalServiceOperationRole, method: HttpOperationMethod, route: string, configure?: (operation: IHttpOperationBuilder) => void): IExternalServiceBuilder {
        requireText(name, 'name');
        requireText(method, 'method');
        requireText(route, 'route');
        const builder = new HttpOperationBuilder(role, method, route);
        configure?.(builder);
        this._operations.set(name, builder.build());
        this._httpOperations.add(name);
        return this;
    }

    private addGrpc(name: string, role: ExternalServiceOperationRole, method: string, keyField: string, bodyField: string, idempotency?: ExternalServiceIdempotency): IExternalServiceBuilder {
        requireText(name, 'name');
        requireText(method, 'method');
        requireText(keyField, 'keyField');
        this._operations.set(name, {
            Role: role,
            Method: method,
            Route: '',
            Headers: {},
            Body: ExternalServiceOperationBody.ReadModel,
            KeyField: keyField,
            BodyField: bodyField,
            HeaderValuesSet: {},
            BodyMap: {},
            BodyOmit: [],
            BodyValues: {},
            ResponsePath: '',
            ResponseMatch: {},
            Idempotency: toWire(idempotency),
            HeaderSecrets: {},
            BodySecrets: {}
        });
        this._grpcOperations.add(name);
        return this;
    }

    private validateOperations(serviceName: string): void {
        if (this._httpOperations.size > 0 && this._type !== ExternalServiceEndpointType.Http) {
            throw new Error(`The external service '${serviceName}' declares HTTP operations (${[...this._httpOperations].join(', ')}), but it is not an HTTP endpoint.`);
        }

        if (this._grpcOperations.size > 0 && this._type !== grpcEndpointType) {
            throw new Error(`The external service '${serviceName}' declares gRPC operations (${[...this._grpcOperations].join(', ')}), but it is not a gRPC endpoint.`);
        }

        for (const name of this._httpOperations) {
            if (!/\{[A-Za-z_][A-Za-z0-9_.-]*\}/.test(this._operations.get(name)!.Route)) {
                throw new Error(`The route of operation '${name}' of the external service '${serviceName}' must contain '{key}', or a placeholder such as '{group}' for a part of the key, where the instance goes.`);
            }
        }

        for (const name of this._grpcOperations) {
            if (!isServiceMethod(this._operations.get(name)!.Method)) {
                throw new Error(`The method of operation '${name}' of the external service '${serviceName}' must be 'package.Service/Method'.`);
            }
        }
    }

    private configureDatabase(type: ExternalServiceEndpointType, { host, database, username, password, port }: DatabaseSettings): IExternalServiceBuilder {
        this._type = type;
        this._host = host;
        this._database = database;
        this._username = username;
        this._password = password;
        this._port = port;
        return this;
    }
}

function requireText(value: string, parameter: string): void {
    if (value.trim().length === 0) {
        throw new Error(`The ${parameter} of an external service operation cannot be empty.`);
    }
}

function isServiceMethod(method: string): boolean {
    const slash = method.indexOf('/');
    return slash > 0 && slash < method.length - 1 && method.indexOf('/', slash + 1) < 0;
}

function isIdempotency(value: string | undefined): value is ExternalServiceIdempotency {
    return value === 'idempotent' || value === 'notIdempotent';
}

function toWire(idempotency: ExternalServiceIdempotency | undefined): ExternalServiceOperationIdempotency {
    switch (idempotency) {
        case 'idempotent': return ExternalServiceOperationIdempotency.Idempotent;
        case 'notIdempotent': return ExternalServiceOperationIdempotency.NotIdempotent;
        default: return ExternalServiceOperationIdempotency.Unspecified;
    }
}
