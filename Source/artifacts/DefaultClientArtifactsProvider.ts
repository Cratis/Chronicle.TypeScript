// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Constructor } from '@cratis/fundamentals';
import { IClientArtifactsProvider } from './IClientArtifactsProvider.js';
import { DecoratorType } from '../types/DecoratorType.js';
import { TypeDiscoverer } from '../types/TypeDiscoverer.js';
import { getProjectionMetadata } from '../projections/declarative/projection.js';
import { getReducerMetadata } from '../reducers/reducer.js';
import { getReadModelReactorMetadata } from '../readModels/readModelReactor.js';
import { isGraphElement } from '../projections/graphs/isGraphElement.js';

/**
 * Represents the default provider for discovered client artifacts.
 */
export class DefaultClientArtifactsProvider implements IClientArtifactsProvider {
    /** Singleton default provider using the shared {@link TypeDiscoverer}. */
    static readonly default = new DefaultClientArtifactsProvider(TypeDiscoverer.default);

    /**
     * Initializes a new instance of the {@link DefaultClientArtifactsProvider} class.
     * @param discoverer - The discoverer instance that provides discovered types.
     */
    constructor(private readonly discoverer: TypeDiscoverer) {}

    /** @inheritdoc */
    get triggers(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Trigger);
    }

    /** @inheritdoc */
    get occurrenceHandlers(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.OccurrenceHandler);
    }

    /** @inheritdoc */
    get eventTypes(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.EventType);
    }

    /** @inheritdoc */
    get readModels(): Constructor[] {
        // A node or an edge uses the property mapping decorators but is never a read model of its own.
        const types = new Set([
            ...this.discoverer.getTypesByDecoratorType(DecoratorType.ReadModel),
            ...this.discoverer.getPropertyOnlyModels()
        ].filter(type => !isGraphElement(type)));
        const referencedModels = [
            ...this.projections.map(projection => getProjectionMetadata(projection)?.readModelType),
            ...this.reducers.map(reducer => getReducerMetadata(reducer)?.readModel)
        ];
        for (const type of referencedModels) {
            if (type) types.add(type);
        }
        for (const reactor of this.readModelReactors) {
            const type = getReadModelReactorMetadata(reactor)?.readModel;
            if (type && !isGraphElement(type)) types.add(type);
        }
        return Array.from(types);
    }

    /** @inheritdoc */
    get reactors(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Reactor);
    }

    /** @inheritdoc */
    get readModelReactors(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.ReadModelReactor);
    }

    /** @inheritdoc */
    get reducers(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Reducer);
    }

    /** @inheritdoc */
    get seeders(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Seeder);
    }

    /** @inheritdoc */
    get constraints(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Constraint);
    }

    /** @inheritdoc */
    get projections(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Projection);
    }

    /** @inheritdoc */
    get webhooks(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Webhook);
    }

    /** @inheritdoc */
    get captures(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.Capture);
    }

    get eventTypeMigrations(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.EventTypeMigration);
    }

    /** @inheritdoc */
    get globalForHandlers(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.GlobalForHandler);
    }

    /** @inheritdoc */
    get eventSources(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.EventSource);
    }

    /** @inheritdoc */
    get graphElements(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.GraphElement);
    }

    /** @inheritdoc */
    get graphProjections(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.GraphProjection);
    }

    /** @inheritdoc */
    get graphViews(): Constructor[] {
        return this.discoverer.getTypesByDecoratorType(DecoratorType.GraphView);
    }
}
