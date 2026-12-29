// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { create, createFileRegistry, fromBinary, toBinary, type DescMessage } from '@bufbuild/protobuf';
import { FieldDescriptorProto_Label, FieldDescriptorProto_Type, FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { Server, ServerCredentials, status, type Metadata, type ServiceError } from '@grpc/grpc-js';

/**
 * The host name the kernel container uses to reach this process (see the webhook receiver); override with
 * CHRONICLE_INTEGRATION_WEBHOOK_HOST when the kernel reaches this process differently.
 */
const receiverHost = process.env.CHRONICLE_INTEGRATION_WEBHOOK_HOST ?? 'host.docker.internal';

/** A call the external gRPC service received. */
export interface ReceivedGrpcCall {
    readonly method: string;
    readonly metadata: Record<string, string>;
    readonly request: Record<string, string>;
}

const field = (name: string, number: number) => ({
    name, number, type: FieldDescriptorProto_Type.STRING, label: FieldDescriptorProto_Label.OPTIONAL, jsonName: name
});

const descriptorSet = create(FileDescriptorSetSchema, {
    file: [{
        name: 'customers.proto',
        package: 'customers',
        syntax: 'proto3',
        messageType: [
            { name: 'Customer', field: [field('id', 1), field('name', 2)] },
            { name: 'CustomerKey', field: [field('id', 1)] },
            { name: 'Nothing' }
        ],
        service: [{
            name: 'Customers',
            method: [
                { name: 'Put', inputType: '.customers.Customer', outputType: '.customers.Customer' },
                { name: 'Delete', inputType: '.customers.CustomerKey', outputType: '.customers.Nothing' },
                { name: 'Get', inputType: '.customers.CustomerKey', outputType: '.customers.Customer' }
            ]
        }]
    }]
});

const registry = createFileRegistry(descriptorSet);
const message = (name: string): DescMessage => registry.getMessage(`customers.${name}`)!;

/** The descriptor set the kernel reads the service with, as there is no gRPC server reflection here. */
export const customersDescriptorSet: Uint8Array = toBinary(FileDescriptorSetSchema, descriptorSet);

/**
 * An in-memory external gRPC service (customers.Customers: Put, Delete, Get) over h2c. Every call is recorded with its metadata.
 */
export class ExternalGrpcServiceReceiver {
    private readonly _calls: ReceivedGrpcCall[] = [];
    private readonly _instances = new Map<string, string>();
    private _server: Server | undefined;
    private _port = 0;

    /** Gets the calls received so far, in arrival order. */
    get calls(): ReadonlyArray<ReceivedGrpcCall> {
        return this._calls;
    }

    /** Gets the names of the customers stored by key. */
    get instances(): ReadonlyMap<string, string> {
        return this._instances;
    }

    /** Gets the URL the kernel reaches the service on. */
    get baseUrl(): string {
        return `http://${receiverHost}:${this._port}`;
    }

    /**
     * Gets the calls to a method.
     * @param method - The method name, such as Put.
     * @returns The matching calls.
     */
    callsTo(method: string): ReadonlyArray<ReceivedGrpcCall> {
        return this._calls.filter(_ => _.method === method);
    }

    /** Starts listening on all interfaces on a free port. */
    async start(): Promise<void> {
        const server = new Server();
        const handler = (method: string, input: string, output: string, handle: (request: Record<string, string>) => Record<string, string> | undefined) => ({
            path: `/customers.Customers/${method}`,
            requestStream: false,
            responseStream: false,
            requestSerialize: (value: Buffer) => value,
            responseSerialize: (value: Buffer) => value,
            requestDeserialize: (bytes: Buffer) => bytes,
            responseDeserialize: (bytes: Buffer) => bytes,
            handler: (call: { request: Buffer; metadata: Metadata }, callback: (error: Partial<ServiceError> | null, value?: Buffer) => void) => {
                const request = fromBinary(message(input), call.request) as unknown as Record<string, string>;
                const metadata: Record<string, string> = {};
                for (const [name, values] of Object.entries(call.metadata.getMap())) metadata[name] = String(values);
                this._calls.push({ method, metadata, request: { ...request } });
                const response = handle(request);
                if (response === undefined) {
                    callback({ code: status.NOT_FOUND, details: 'Not found' });
                    return;
                }
                callback(null, Buffer.from(toBinary(message(output), create(message(output), response))));
            }
        });

        const definitions = {
            Put: handler('Put', 'Customer', 'Customer', request => {
                this._instances.set(request.id, request.name);
                return { id: request.id, name: request.name };
            }),
            Delete: handler('Delete', 'CustomerKey', 'Nothing', request => {
                this._instances.delete(request.id);
                return {};
            }),
            Get: handler('Get', 'CustomerKey', 'Customer', request =>
                this._instances.has(request.id) ? { id: request.id, name: this._instances.get(request.id)! } : undefined)
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.addService(definitions as any, Object.fromEntries(Object.entries(definitions).map(([name, definition]) => [name, definition.handler])) as any);

        this._port = await new Promise<number>((resolve, reject) => {
            server.bindAsync('0.0.0.0:0', ServerCredentials.createInsecure(), (error, port) => error ? reject(error) : resolve(port));
        });
        this._server = server;
    }

    /** Stops the server. */
    async stop(): Promise<void> {
        const server = this._server;
        if (!server) return;
        this._server = undefined;
        await new Promise<void>(resolve => server.tryShutdown(() => resolve()));
    }
}
