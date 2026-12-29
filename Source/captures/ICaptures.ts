// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Whether a capture is currently pulling anything in. */
export type CaptureStatus = 'stopped' | 'started';

/**
 * A capture the kernel is holding: something outside Chronicle, pulled in and appended as events.
 */
export interface Capture {
    /** The identifier the capture is held under. */
    readonly id: string;

    /** Its display name, as the declaration named it. */
    readonly name: string;

    /** The Capture Declaration Language text that defines it. */
    readonly declaration: string;

    /** Whether it is currently running. */
    readonly status: CaptureStatus;

    /** Whether the capture is currently pulling anything in. */
    readonly isStarted: boolean;
}

/**
 * Something the kernel had to say about a capture declaration, with the position it refers to.
 */
export interface CaptureValidationMessage {
    /** What is wrong, or worth knowing. */
    readonly message: string;

    /** The line the message refers to. */
    readonly line: number;

    /** The column the message refers to. */
    readonly column: number;
}

/**
 * What the kernel made of a capture declaration.
 *
 * A declaration is a piece of text, so the first thing that can go wrong is that the kernel cannot make
 * sense of it. That is an ordinary outcome of writing in a language rather than an exception, and the
 * messages are what you show whoever wrote it, so this is a result rather than a throw.
 */
export type CaptureDeclarationResult =
    | {
        /** The declaration was accepted. */
        readonly isSuccess: true;

        /** The capture as the kernel now holds it. */
        readonly capture: Capture;

        /** Anything worth knowing that did not stop it being accepted. */
        readonly messages: readonly CaptureValidationMessage[];
    }
    | {
        /** The kernel could not accept the declaration, and nothing was saved or started. */
        readonly isSuccess: false;

        /** What is wrong with it, each naming a line and column. */
        readonly messages: readonly CaptureValidationMessage[];
    };

/**
 * An event a capture appended, as read back from the event log.
 */
export interface CapturedEvent {
    /** The identity of the event within its capture, which is its sequence number. */
    readonly id: string;

    /** The JSON representation of the event. */
    readonly content: string;

    /** The identifier of the event's type. */
    readonly eventTypeId: string;

    /** The event source the event was appended for. */
    readonly eventSourceId: string;

    /** The position of the event in the event log. */
    readonly sequenceNumber: bigint;

    /** When the event was appended, as the ISO 8601 text the kernel returned. */
    readonly occurred: string;
}

/**
 * Options for {@link ICaptures.register}.
 */
export interface RegisterCaptureOptions {
    /** Whether the capture should be running afterwards. Defaults to true. */
    readonly start?: boolean;
}

/**
 * The captures an event store holds: sources outside Chronicle, pulled in and appended as events.
 *
 * A capture is defined by a Capture Declaration Language document. The kernel parses it, holds it, and
 * runs it, so the client's job is to get declarations to the kernel and to report back what it made of them.
 *
 * Most applications declare a class with the `@capture` decorator and let discovery register it on connect.
 * Reach for this directly when the declaration is not known at build time, or to inspect and control what is
 * running.
 */
export interface ICaptures {
    /**
     * Gets every capture the event store holds, running or not.
     * @returns The captures, in whatever order the kernel returns them.
     */
    getAll(): Promise<Capture[]>;

    /**
     * Observes every capture, re-emitting the full set whenever any of them changes.
     * Use this rather than polling {@link getAll} to keep a view of what is running up to date.
     * @returns An async iterable emitting the full set on every change.
     */
    observeAll(): AsyncIterable<Capture[]>;

    /**
     * Saves a declaration under an identifier, replacing whatever was held there. Saving does not start the
     * capture, and the kernel refuses to change a capture that is started: stop it first.
     * @param id - The identifier, a GUID, to hold the capture under.
     * @param declaration - The Capture Declaration Language document.
     * @returns The capture as saved, or what is wrong with the declaration.
     */
    save(id: string, declaration: string): Promise<CaptureDeclarationResult>;

    /**
     * Checks a declaration without saving anything. This is what an editor calls as the declaration is typed.
     * @param declaration - The document to check.
     * @returns Empty when the kernel is happy with it; otherwise what is wrong, with line and column.
     */
    validate(declaration: string): Promise<CaptureValidationMessage[]>;

    /**
     * Starts the capture held under an identifier, so it begins appending what its source produces.
     * @param id - The capture to start.
     * @returns Empty when it started; otherwise why it could not.
     */
    start(id: string): Promise<CaptureValidationMessage[]>;

    /**
     * Stops the capture held under an identifier. It stays saved, and can be started again.
     * @param id - The capture to stop.
     */
    stop(id: string): Promise<void>;

    /**
     * Removes the capture held under an identifier entirely. Events it already appended are facts and stay
     * exactly where they are.
     * @param id - The capture to delete.
     */
    delete(id: string): Promise<void>;

    /**
     * Gets the events the named capture has appended, most recent first.
     * @param captureName - The name of the capture, as its declaration names it.
     * @param maxEvents - How many events to return at most; zero or omitted leaves it to the kernel, which returns 200.
     * @returns The captured events, most recent first.
     */
    capturedEvents(captureName: string, maxEvents?: number): Promise<CapturedEvent[]>;

    /**
     * Makes the kernel hold a declaration under an identifier and, by default, run it.
     *
     * This is what discovery does for a `@capture` class on every connect, and it is safe to repeat: a capture
     * the kernel already holds with the same declaration is left alone (and started if it should be running and
     * is not). One whose declaration changed is stopped first, because the kernel refuses to change a started
     * capture, then saved and, when it should run, started again.
     * @param id - The identifier, a GUID, to hold the capture under.
     * @param declaration - The Capture Declaration Language document.
     * @param options - Whether the capture should be running afterwards.
     * @returns Whether the kernel accepted it, and what it had to say.
     */
    register(id: string, declaration: string, options?: RegisterCaptureOptions): Promise<CaptureDeclarationResult>;

    /**
     * Registers every `@capture` class discovered in the application. Called during startup registration.
     */
    registerDiscovered(): Promise<void>;
}
