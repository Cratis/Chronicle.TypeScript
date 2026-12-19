// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Constructor, PropertyAccessor } from '@cratis/fundamentals';
import type { UniqueConstraintMode } from './UniqueConstraintMode.js';

/**
 * Defines the builder for building unique constraints.
 * Matches the C# IUniqueConstraintBuilder contract.
 */
export interface IUniqueConstraintBuilder {
    /**
     * Defines the name of the unique constraint.
     * The name is optional and if not provided, it will use the type name the constraint belongs to.
     * @param name - Name to use.
     * @returns This builder for fluent chaining.
     */
    withName(name: string): IUniqueConstraintBuilder;

    /**
     * Specifies how claimed values are retained. The default keeps one value per event source.
     * @param mode - The retention mode.
     * @returns This builder for fluent chaining.
     */
    withMode(mode: UniqueConstraintMode): IUniqueConstraintBuilder;

    /**
     * Constrains on specific properties of an event type.
     * @param eventType - The event type constructor the properties belong to.
     * @param properties - Property accessor expressions for specifying the properties on the event.
     * @returns This builder for fluent chaining.
     */
    on<TEvent>(eventType: Constructor<TEvent>, ...properties: PropertyAccessor<TEvent>[]): IUniqueConstraintBuilder;

    /**
     * Ignores casing when comparing property values during constraint evaluation.
     * @returns This builder for fluent chaining.
     */
    ignoreCasing(): IUniqueConstraintBuilder;

    /**
     * Adds an event type that removes this unique property constraint (e.g. a deletion event).
     * Repeated calls retain distinct event types in registration order.
     * In per-value mode, the properties name the value the event releases, in the same order as the
     * constrained properties; without properties the event releases every value its event source holds.
     * Per-event-source mode always releases the one value the event source holds.
     * @param eventType - The event constructor that removes the constraint.
     * @param properties - Optional property accessors carrying the value to release in per-value mode.
     * @returns This builder for fluent chaining.
     */
    removedWith<TEvent>(eventType: Constructor<TEvent>, ...properties: PropertyAccessor<TEvent>[]): IUniqueConstraintBuilder;

    /**
     * Adds an event type that removes this unique property constraint, releasing every value its event source holds.
     * @param eventType - The event constructor that removes the constraint.
     * @returns This builder for fluent chaining.
     */
    removedWith(eventType: Function): IUniqueConstraintBuilder;

    /**
     * Specifies a static message to use when the unique constraint is violated.
     * @param message - The violation message.
     * @returns This builder for fluent chaining.
     */
    withMessage(message: string): IUniqueConstraintBuilder;

    /**
     * Specifies a provider function that produces the violation message dynamically.
     * @param messageProvider - Callback that returns the violation message.
     * @returns This builder for fluent chaining.
     */
    withMessageFrom(messageProvider: () => string): IUniqueConstraintBuilder;
}
