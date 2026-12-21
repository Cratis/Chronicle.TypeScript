// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { AddWebhooksRequest } from '@cratis/chronicle.contracts';
import { chai, describe, expect, it } from 'vitest';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import type { ChronicleConnection } from '../../connection/index.js';
import type { IEventTypes } from '../../events/IEventTypes.js';
import { IncompatibleChronicleServer, WebhookSigningMode, type IWebhookDefinitionBuilder } from '../../index.js';
import { Webhooks } from '../Webhooks.js';

chai.should();

const supportsSigning = 'message WebhookDefinition {\n   WebhookSigningMode Signing = 10;\n}';
const ignoresSigning = 'message WebhookDefinition { string Identifier = 2; }';

interface Kernel {
    readonly name: string;
    readonly schema: string;
}

/** A connection whose transport is replaced while the signing check is in flight, as a reconnect does. */
class a_connection_that_reconnects {
    readonly writes: { kernel: string; request: AddWebhooksRequest }[] = [];
    readonly checkedOn: string[] = [];
    transportGeneration = 1;
    private _current: Kernel;
    private readonly _reconnects: Kernel[];

    constructor(first: Kernel, ...reconnects: Kernel[]) {
        this._current = first;
        this._reconnects = reconnects;
    }

    get connections() {
        const answeredBy = this._current;
        return {
            getDescriptorSet: async () => {
                this.checkedOn.push(answeredBy.name);
                const next = this._reconnects.shift();
                if (next) {
                    this._current = next;
                    this.transportGeneration++;
                }
                return { SchemaDefinition: answeredBy.schema };
            }
        };
    }

    get webhooks() {
        const kernel = this._current;
        return {
            addWebhooks: async (request: AddWebhooksRequest) => {
                this.writes.push({ kernel: kernel.name, request });
                return { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [] };
            }
        };
    }
}

function webhooksOn(connection: a_connection_that_reconnects): Webhooks {
    return new Webhooks('store', connection as unknown as ChronicleConnection, { all: [] } as unknown as IEventTypes, { webhooks: [] } as unknown as IClientArtifactsProvider);
}

const signed = (builder: IWebhookDefinitionBuilder) => builder.withSigning!(WebhookSigningMode.Ed25519);
const newer: Kernel = { name: 'newer', schema: supportsSigning };
const older: Kernel = { name: 'older', schema: ignoresSigning };

describe('when the connection moves to a kernel that ignores signing during a signed registration', () => {
    it('should refuse the registration without writing to either kernel', async () => {
        const connection = new a_connection_that_reconnects(newer, older);
        await expect(webhooksOn(connection).register('audit', 'https://example.test/audit', signed)).rejects.toBeInstanceOf(IncompatibleChronicleServer);
        connection.writes.should.deep.equal([]);
    });
});

describe('when the connection moves to another kernel that supports signing during a signed registration', () => {
    it('should check again and write only to the kernel it checked', async () => {
        const connection = new a_connection_that_reconnects(newer, { name: 'replacement', schema: supportsSigning });
        await webhooksOn(connection).register('audit', 'https://example.test/audit', signed);
        connection.checkedOn.should.deep.equal(['newer', 'replacement']);
        connection.writes.map(write => write.kernel).should.deep.equal(['replacement']);
    });
});

describe('when the connection keeps changing during a signed registration', () => {
    it('should refuse the registration without writing', async () => {
        const connection = new a_connection_that_reconnects(newer, newer, newer, newer);
        await expect(webhooksOn(connection).register('audit', 'https://example.test/audit', signed)).rejects.toBeInstanceOf(IncompatibleChronicleServer);
        connection.writes.should.deep.equal([]);
    });
});
