// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { PropertyAccessor, PropertyPathResolverProxyHandler } from '@cratis/fundamentals';
import { ISetBuilder } from './ISetBuilder.js';
import { constantValueExpression } from '../constantValueExpression.js';
import { CausedByProperty, causedByExpression } from '../causedBy.js';
import { eventContextPropertyExpression } from '../eventContextPropertyExpression.js';
import { templateExpression } from '../templateExpression.js';

/** Event-value assignments shared with graph mappings and composite keys, which do not support templates. */
export class EventValueSetBuilder<TEvent, TParentBuilder> implements Omit<ISetBuilder<TEvent, TParentBuilder>, 'toTemplate'> {
    constructor(
        private readonly _readModelProperty: string,
        private readonly _setProperty: (readModelProp: string, expression: string) => void,
        private readonly _parent: TParentBuilder
    ) {}

    /** @inheritdoc */
    to(eventPropertyAccessor: PropertyAccessor<TEvent>): TParentBuilder {
        const handler = new PropertyPathResolverProxyHandler();
        const proxy = new Proxy({}, handler);
        eventPropertyAccessor(proxy as TEvent);
        return this.setExpression(handler.property);
    }

    /** @inheritdoc */
    toValue<TProperty>(value: TProperty): TParentBuilder {
        return this.setExpression(constantValueExpression(value));
    }

    /** @inheritdoc */
    toEventContextProperty(contextPropertyName: string): TParentBuilder {
        return this.setExpression(eventContextPropertyExpression(contextPropertyName));
    }

    /** @inheritdoc */
    toEventSourceId(): TParentBuilder {
        return this.setExpression('$eventSourceId');
    }

    /** @inheritdoc */
    toCausedBy(property?: CausedByProperty): TParentBuilder {
        return this.setExpression(causedByExpression(property));
    }

    /** Records the mapping and returns its owning builder. */
    protected setExpression(expression: string): TParentBuilder {
        this._setProperty(this._readModelProperty, expression);
        return this._parent;
    }
}

/**
 * Concrete implementation of {@link ISetBuilder} for projection property mappings.
 * @template TEvent - The event type.
 * @template TParentBuilder - The parent builder type.
 */
export class SetBuilder<TEvent, TParentBuilder> extends EventValueSetBuilder<TEvent, TParentBuilder> implements ISetBuilder<TEvent, TParentBuilder> {
    /** @inheritdoc */
    toTemplate(template: string): TParentBuilder {
        return this.setExpression(templateExpression(template));
    }
}
