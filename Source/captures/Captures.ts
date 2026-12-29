// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { CaptureDetailsResponse, CapturedEventResponse, CaptureValidationMessage as WireMessage } from '@cratis/chronicle.contracts';
import { CaptureStatus as WireStatus } from '@cratis/chronicle.contracts';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { ChronicleConnection } from '../connection/index.js';
import { ensureCommandResponse, ensureCommandSuccess, ensureQuerySuccess } from '../connection/callResults.js';
import { fromContractsGuid, Guid, toContractsGuid } from '../connection/Guid.js';
import { createLogger } from '../logging/createLogger.js';
import { getCaptureMetadata } from './capture.js';
import type {
    Capture,
    CaptureDeclarationResult,
    CapturedEvent,
    CaptureValidationMessage,
    ICaptures,
    RegisterCaptureOptions
} from './ICaptures.js';

/**
 * Implements {@link ICaptures}.
 */
export class Captures implements ICaptures {
    /**
     * Creates a new {@link Captures} instance.
     * @param _eventStore - Event store name.
     * @param _namespace - The namespace captured events are read from.
     * @param _connection - Chronicle connection.
     * @param _clientArtifacts - Client artifacts provider.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection,
        private readonly _clientArtifacts?: IClientArtifactsProvider
    ) {}

    /** @inheritdoc */
    async getAll(): Promise<Capture[]> {
        const response = await this._connection.captures.getCaptures({ EventStore: this._eventStore });
        return (ensureQuerySuccess('get captures', response) ?? []).map(toCapture);
    }

    /** @inheritdoc */
    async *observeAll(): AsyncIterable<Capture[]> {
        for await (const response of this._connection.captures.observeCaptures({ EventStore: this._eventStore })) {
            yield (ensureQuerySuccess('observe captures', response) ?? []).map(toCapture);
        }
    }

    /** @inheritdoc */
    async save(id: string, declaration: string): Promise<CaptureDeclarationResult> {
        const response = ensureCommandResponse('save capture', await this._connection.captures.saveCapture({
            EventStore: this._eventStore,
            Id: toWireId(id),
            Declaration: declaration
        }));
        const messages = (response?.Messages ?? []).map(toMessage);

        // The kernel answers a rejected declaration with messages and no capture, so an absent capture is what
        // says it did not take, not the presence of messages, which a declaration can carry while still being accepted.
        return response?.Capture
            ? { isSuccess: true, capture: toCapture(response.Capture), messages }
            : { isSuccess: false, messages };
    }

    /** @inheritdoc */
    async validate(declaration: string): Promise<CaptureValidationMessage[]> {
        const response = ensureCommandResponse('validate capture declaration', await this._connection.captures.validateCaptureDeclaration({
            EventStore: this._eventStore,
            Declaration: declaration
        }));
        return (response?.Messages ?? []).map(toMessage);
    }

    /** @inheritdoc */
    async start(id: string): Promise<CaptureValidationMessage[]> {
        const response = ensureCommandResponse('start capture', await this._connection.captures.startCapture({
            EventStore: this._eventStore,
            CaptureId: toWireId(id)
        }));
        return (response?.Messages ?? []).map(toMessage);
    }

    /** @inheritdoc */
    async stop(id: string): Promise<void> {
        ensureCommandSuccess('stop capture', await this._connection.captures.stopCapture({
            EventStore: this._eventStore,
            CaptureId: toWireId(id)
        }));
    }

    /** @inheritdoc */
    async delete(id: string): Promise<void> {
        ensureCommandSuccess('delete capture', await this._connection.captures.deleteCapture({
            EventStore: this._eventStore,
            CaptureId: toWireId(id)
        }));
    }

    /** @inheritdoc */
    async capturedEvents(captureName: string, maxEvents = 0): Promise<CapturedEvent[]> {
        const response = await this._connection.captures.capturedEvents({
            EventStore: this._eventStore,
            CaptureName: captureName,
            Namespace: this._namespace,
            MaxEvents: maxEvents
        });
        return (ensureQuerySuccess('read captured events', response) ?? []).map(toCapturedEvent);
    }

    /** @inheritdoc */
    async register(id: string, declaration: string, options?: RegisterCaptureOptions): Promise<CaptureDeclarationResult> {
        const shouldStart = options?.start ?? true;
        const wireId = toWireId(id);
        const normalized = fromContractsGuid(wireId).toString().toLowerCase();
        const held = (await this.getAll()).find(capture => capture.id.toLowerCase() === normalized);

        if (held && held.declaration === declaration) {
            if (shouldStart && !held.isStarted) {
                const problems = await this.start(id);
                if (problems.length > 0) {
                    return { isSuccess: false, messages: problems };
                }
            }
            return { isSuccess: true, capture: held, messages: [] };
        }

        // The kernel refuses to change a started capture, so one whose declaration changed is stopped first.
        if (held?.isStarted) {
            await this.stop(id);
        }

        const saved = await this.save(id, declaration);
        if (saved.isSuccess && shouldStart) {
            const problems = await this.start(id);
            if (problems.length > 0) {
                return { isSuccess: false, messages: problems };
            }
        }
        return saved;
    }

    /** @inheritdoc */
    async registerDiscovered(): Promise<void> {
        for (const type of this._clientArtifacts?.captures ?? []) {
            const metadata = getCaptureMetadata(type);
            if (!metadata) {
                continue;
            }

            const result = await this.register(metadata.id, metadata.declaration, { start: metadata.start });
            if (!result.isSuccess) {
                // One capture the kernel cannot parse or start must not take the rest of the registration down with it,
                // and the messages name the line and column so the cause is obvious.
                createLogger('@cratis/chronicle/Captures', this._connection.logger).warn(
                    `Capture '${metadata.id}' was rejected: ${result.messages.map(formatMessage).join('; ')}`);
            }
        }
    }
}

function toWireId(id: string) {
    if (!Guid.isGuid(id)) {
        throw new Error(`A capture id must be a GUID, but '${id}' is not.`);
    }
    return toContractsGuid(Guid.parse(id));
}

function formatMessage(message: CaptureValidationMessage): string {
    return `${message.line}:${message.column}: ${message.message}`;
}

function toMessage(message: WireMessage): CaptureValidationMessage {
    return { message: message.Message, line: message.Line, column: message.Column };
}

function toCapture(details: CaptureDetailsResponse): Capture {
    const status = details.Status === WireStatus.Started ? 'started' : 'stopped';
    return {
        id: details.Id,
        name: details.Name,
        declaration: details.Declaration,
        status,
        isStarted: status === 'started'
    };
}

function toCapturedEvent(event: CapturedEventResponse): CapturedEvent {
    return {
        id: event.Id,
        content: event.Content,
        eventTypeId: event.Context?.EventType?.Id ?? '',
        eventSourceId: event.Context?.EventSourceId ?? '',
        sequenceNumber: event.Context?.SequenceNumber ?? 0n,
        occurred: event.Context?.Occurred?.Value ?? ''
    };
}
