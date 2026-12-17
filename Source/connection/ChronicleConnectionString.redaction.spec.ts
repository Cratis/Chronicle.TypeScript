// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ChronicleConnectionString } from './ChronicleConnectionString.js';

const server = 'chronicle://server.example:35000';
const withUserInfo = 'chronicle://placeholder-user:placeholder-password@server.example:35000';

const optionsAllowingAtSign = [
    'apiKey', 'certificatePath', 'certificatePassword', 'loadBalancer', 'srvNameServer', 'CeRtIfIcAtEpAtH', 'certificate%50ath'
];

const uncertainInputs = [
    `${server}?`,
    `${server}?loadBalancer=RoundRobin`,
    `${server}?apiKey=placeholder%3D%26%2F`,
    `${server}?certificatePassword=placeholder%3F%40`,
    `${server}?customCredential=placeholder`,
    `${server}?neutral=placeholder`,
    `${server}?Host=placeholder-user&Port=1753198871`,
    `${withUserInfo}/`,
    `${withUserInfo}/placeholder-path`,
    `${withUserInfo}/path#placeholder-fragment`,
    'chronicle://placeholder-user:placeholder-password@server.example#placeholder-fragment',
    'chronicle://placeholder-user:placeholder%3F%40@server.example?neutral=value',
    'chronicle://placeholder-user:placeholder@password@server.example?neutral=value',
    'chronicle://[::1]:35000?neutral=placeholder',
    'chronicle://server.example:35000,other.example:35001?neutral=placeholder',
    ...optionsAllowingAtSign.map(option => `chronicle://placeholder-user:1753198871?${option}=placeholder-tail@server.example:35000`)
];

const malformedInputs = [
    '',
    '  ',
    'chronicle://',
    'chronicle://placeholder host:35000',
    'chronicle://server.example:0',
    'chronicle://server.example:65536',
    'chronicle://server.example:0x88b8',
    'chronicle://server.example:3.5e4',
    'chronicle://[placeholder-user:1753198871',
    'chronicle://server.example:placeholder-password',
    'chronicle://placeholder-user:nonnumeric?neutral=placeholder-tail@server.example:35000',
    'unsupported://placeholder-user:placeholder-password@server.example:35000',
    'Host=server.example;Port=35000;Username=placeholder-user;Password=placeholder-password'
];

describe('ChronicleConnectionString redaction', () => {
    describe('when the connection text contains only a validated authority', () => {
        it.each([
            ['chronicle://server.example', server],
            [withUserInfo, 'chronicle://REDACTED:REDACTED@server.example:35000'],
            ['chronicle://placeholder-user@server.example', 'chronicle://REDACTED@server.example:35000'],
            ['chronicle://:placeholder-password@server.example', server],
            ['chronicle://placeholder%3Auser:placeholder%2F%3F%40@server.example', 'chronicle://REDACTED:REDACTED@server.example:35000'],
            ['chronicle://placeholder-user:placeholder-password@[::1]:35000', 'chronicle://REDACTED:REDACTED@::1:35000'],
            ['chronicle://placeholder-user:placeholder-password@server.example:35001,other.example',
                'chronicle://REDACTED:REDACTED@server.example:35001,other.example:35000'],
            ['CHRONICLE+SRV://cluster.example', 'chronicle+srv://cluster.example:35000']
        ])('should project the same masked endpoint for case %#', (input, expected) => {
            expect(ChronicleConnectionString.redact(input)).toBe(expected);
            expect(new ChronicleConnectionString(input).redacted).toBe(expected);
        });
    });

    describe('when the connection text contains unattributable details', () => {
        it.each(uncertainInputs)('should discard the whole string for case %#', input => {
            expect(ChronicleConnectionString.redact(input)).toBe('REDACTED');
            expect(new ChronicleConnectionString(input).redacted).toBe('REDACTED');
        });
    });

    describe('when the connection text is malformed or unsupported', () => {
        it.each(malformedInputs)('should return the opaque fallback without throwing for case %#', input => {
            expect(ChronicleConnectionString.redact(input)).toBe('REDACTED');
        });
    });

    describe('when rendering a connection string for use rather than for logging', () => {
        it.each([
            withUserInfo,
            `${server}?apiKey=placeholder%26%3D`,
            `${server}?certificatePassword=placeholder%40%2F`
        ])('should still serialize the credentials for case %#', input => {
            expect(new ChronicleConnectionString(input).toString()).toBe(input);
        });
    });

    describe('when construction rejects an untrusted server address', () => {
        it.each([
            ['chronicle://[placeholder-user:1753198871', 'placeholder-user'],
            ['chronicle://:1753198871', '1753198871'],
            ['chronicle://server.example:placeholder-password', 'placeholder-password']
        ])('should not echo the untrusted address in the error for case %#', (input, marker) => {
            expect(() => new ChronicleConnectionString(input)).toThrow(expect.objectContaining({
                message: expect.not.stringContaining(marker)
            }));
        });
    });
});
