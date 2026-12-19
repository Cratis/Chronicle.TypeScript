// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Constructor, PropertyAccessor, PropertyPathResolverProxyHandler } from '@cratis/fundamentals';
import type { JsonSchema } from '../../schemas/JsonSchema.js';
import { getEventTypeFor, getEventTypeJsonSchemaFor } from '../eventTypeDecorator.js';
import { PropertyDoesNotExistOnEventType } from './PropertyDoesNotExistOnEventType.js';
import { IUniqueConstraintBuilder } from './IUniqueConstraintBuilder.js';
import { UniqueConstraintMode } from './UniqueConstraintMode.js';

/** Resolves a property path string from a {@link PropertyAccessor}. */
function resolvePropertyPath<T>(accessor: PropertyAccessor<T>): string {
    const handler = new PropertyPathResolverProxyHandler();
    const proxy = new Proxy({}, handler);
    accessor(proxy as T);
    return handler.path;
}

/**
 * Throws when the schema of an event type declares its properties and a path names one it does not have.
 * Segments below a property whose shape the schema does not describe are not checked; a segment below a scalar is refused.
 */
function throwIfPropertyIsMissing(eventType: Function, paths: string[]): void {
    const schema = getEventTypeJsonSchemaFor(eventType);
    for (const path of paths) {
        let current: JsonSchema | undefined = schema;
        for (const segment of path.split('.')) {
            // Inherited object members are never event properties, whatever the schema describes.
            if (segment in Object.prototype || isScalar(current)) throw new PropertyDoesNotExistOnEventType(getEventTypeFor(eventType).id.value, path);
            const properties: Record<string, JsonSchema> | undefined = current?.items?.properties ?? current?.properties;
            if (!properties || Object.keys(properties).length === 0) break;
            current = Object.hasOwn(properties, segment) ? properties[segment] : undefined;
            if (!current) throw new PropertyDoesNotExistOnEventType(getEventTypeFor(eventType).id.value, path);
        }
    }
}

function isScalar(schema: JsonSchema | undefined): boolean {
    const type = schema?.items?.type ?? schema?.type;
    return type !== undefined && type !== 'object' && type !== 'array';
}

/** Captured definition of a unique constraint event entry. */
export interface UniqueConstraintEventEntry {
    eventTypeId: string;
    properties: string[];
}

/** Captured definition of a unique constraint. */
export interface UniqueConstraintCapture {
    name?: string;
    eventDefinitions: UniqueConstraintEventEntry[];
    ignoreCasing: boolean;
    /** The most recently specified removal event type (retained for legacy capture consumers). */
    removedWithEventTypeId?: string;
    /** Distinct removal event types in registration order. */
    removedWithEventTypeIds?: string[];
    /** Removal event types that name the value they release in per-value mode. */
    removalEventDefinitions?: UniqueConstraintEventEntry[];
    /** How claimed values are retained; omitted means one value per event source. */
    mode?: UniqueConstraintMode;
    message?: string;
}

/**
 * Implements {@link IUniqueConstraintBuilder}, capturing the unique constraint definition
 * for later serialization and registration with the Kernel.
 */
export class UniqueConstraintBuilder implements IUniqueConstraintBuilder {
    private readonly _capture: UniqueConstraintCapture;

    constructor(capture: UniqueConstraintCapture) {
        this._capture = capture;
    }

    /** @inheritdoc */
    withName(name: string): IUniqueConstraintBuilder {
        this._capture.name = name;
        return this;
    }

    /** @inheritdoc */
    withMode(mode: UniqueConstraintMode): IUniqueConstraintBuilder {
        this._capture.mode = mode;
        return this;
    }

    /** @inheritdoc */
    on<TEvent>(eventType: Constructor<TEvent>, ...properties: PropertyAccessor<TEvent>[]): IUniqueConstraintBuilder {
        const eventTypeId = getEventTypeFor(eventType).id.value;
        const paths = properties.map(p => resolvePropertyPath(p));
        const existing = this._capture.eventDefinitions.find(d => d.eventTypeId === eventTypeId);
        if (existing) {
            existing.properties.push(...paths);
        } else {
            this._capture.eventDefinitions.push({ eventTypeId, properties: paths });
        }
        return this;
    }

    /** @inheritdoc */
    ignoreCasing(): IUniqueConstraintBuilder {
        this._capture.ignoreCasing = true;
        return this;
    }

    /** @inheritdoc */
    removedWith<TEvent>(eventType: Constructor<TEvent> | Function, ...properties: PropertyAccessor<TEvent>[]): IUniqueConstraintBuilder {
        const eventTypeId = getEventTypeFor(eventType).id.value;
        const removalEventTypeIds = this._capture.removedWithEventTypeIds ??=
            this._capture.removedWithEventTypeId ? [this._capture.removedWithEventTypeId] : [];
        if (!removalEventTypeIds.includes(eventTypeId)) {
            removalEventTypeIds.push(eventTypeId);
        }
        this._capture.removedWithEventTypeId = eventTypeId;

        // The latest declaration for an event type decides which value it releases, as in the .NET builder.
        const definitions = (this._capture.removalEventDefinitions ?? []).filter(d => d.eventTypeId !== eventTypeId);
        if (properties.length > 0) {
            const paths = properties.map(p => resolvePropertyPath(p));
            throwIfPropertyIsMissing(eventType, paths);
            definitions.push({ eventTypeId, properties: paths });
        }
        if (definitions.length > 0) this._capture.removalEventDefinitions = definitions;
        else delete this._capture.removalEventDefinitions;
        return this;
    }

    /** @inheritdoc */
    withMessage(message: string): IUniqueConstraintBuilder {
        this._capture.message = message;
        return this;
    }

    /** @inheritdoc */
    withMessageFrom(messageProvider: () => string): IUniqueConstraintBuilder {
        this._capture.message = messageProvider();
        return this;
    }
}
