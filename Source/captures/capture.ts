// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { Constructor } from '@cratis/fundamentals';
import { DecoratorType, TypeDiscoverer } from '../types/index.js';
import type { RegisterCaptureOptions } from './ICaptures.js';

/** Metadata key used to store capture information on a class. */
const CAPTURE_METADATA_KEY = 'chronicle:capture';

/**
 * Metadata stored on a capture class.
 */
export interface CaptureMetadata {
    /** The identifier the capture is held under. */
    readonly id: string;

    /** The Capture Declaration Language document defining what the capture pulls in and appends. */
    readonly declaration: string;

    /** Whether the capture should be started once saved. */
    readonly start: boolean;
}

/**
 * Marks a class as a capture an application owns, declared in code so it is discovered and registered like
 * every other artifact.
 *
 * A capture pulls something that is not Chronicle, such as an HTTP API, and appends what it finds as events.
 * Its shape is a Capture Declaration Language document, which is what the kernel understands and holds on to.
 * The capture is saved with the kernel on connect and started, so the source is live as soon as the
 * application is. Pass `{ start: false }` to have it saved but held.
 * @param id - The identifier, a GUID, the capture is held under. Stable: changing it creates a second capture.
 * @param declaration - The Capture Declaration Language document.
 * @param options - Whether the capture should be started once saved. Defaults to started.
 * @returns A class decorator.
 */
export function capture(id: string, declaration: string, options?: RegisterCaptureOptions): ClassDecorator {
    return (target: object) => {
        if (!id) {
            throw new Error('A capture id must be a non-empty string for @capture.');
        }
        if (!declaration || declaration.trim().length === 0) {
            throw new Error('A capture declaration must be a non-empty string for @capture.');
        }

        const metadata: CaptureMetadata = { id, declaration, start: options?.start ?? true };
        Reflect.defineMetadata(CAPTURE_METADATA_KEY, metadata, target);
        TypeDiscoverer.default.register(DecoratorType.Capture, target as Constructor, id);
    };
}

/**
 * Gets capture metadata from a capture class.
 * @param target - The class constructor.
 * @returns The metadata, if any.
 */
export function getCaptureMetadata(target: Function): CaptureMetadata | undefined {
    return Reflect.getMetadata(CAPTURE_METADATA_KEY, target);
}

/**
 * Checks whether a class has capture metadata.
 * @param target - The class constructor.
 * @returns True when decorated as a capture.
 */
export function isCapture(target: Function): boolean {
    return Reflect.hasMetadata(CAPTURE_METADATA_KEY, target);
}
