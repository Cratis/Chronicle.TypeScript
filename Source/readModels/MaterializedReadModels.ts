// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { ChronicleConnection } from '../connection/index.js';
import { getReadModelMetadata } from './readModel.js';
import { deserializeReadModel } from './deserializeReadModel.js';
import type { IMaterializedReadModels } from './IMaterializedReadModels.js';
import { unlimitedPageSize } from './unlimitedPageSize.js';

const defaultTake = 50;
const maxInt32 = 2_147_483_647;
const minInt32 = -2_147_483_648;

/**
 * Implements {@link IMaterializedReadModels} by working with the Chronicle materialized read model gRPC service.
 */
export class MaterializedReadModels implements IMaterializedReadModels {
    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection
    ) {}

    /** @inheritdoc */
    async getInstances<TReadModel>(readModelType: Constructor<TReadModel>, skip: number = 0, take: number = defaultTake): Promise<TReadModel[]> {
        const readModelIdentifier = this.resolveIdentifier(readModelType);
        const { page, pageSize, skipWithinPage } = this.toPageParams(skip, take);

        const response = await this._connection.materializedReadModels.getInstances({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ReadModel: readModelIdentifier,
            Page: page,
            PageSize: pageSize
        });

        let instances = response.Instances.map(json => this.deserialize(readModelType, json));

        if (skipWithinPage > 0) {
            instances = instances.slice(skipWithinPage);
        }

        // The kernel releases compliance values before serving instances, so they are returned as received.
        return instances;
    }

    /** @inheritdoc */
    async *observeInstances<TReadModel>(readModelType: Constructor<TReadModel>, skip: number = 0, take: number = defaultTake): AsyncIterable<TReadModel[]> {
        const readModelIdentifier = this.resolveIdentifier(readModelType);
        const { page, pageSize, skipWithinPage } = this.toPageParams(skip, take);

        for await (const response of this._connection.materializedReadModels.observeInstances({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ReadModel: readModelIdentifier,
            Page: page,
            PageSize: pageSize
        })) {
            let instances = response.Instances.map(json => this.deserialize(readModelType, json));

            if (skipWithinPage > 0) {
                instances = instances.slice(skipWithinPage);
            }

            yield instances;
        }
    }

    private resolveIdentifier<TReadModel>(readModelType: Constructor<TReadModel>): string {
        const metadata = getReadModelMetadata(readModelType);
        return metadata?.id.value ?? readModelType.name;
    }

    private toPageParams(skip: number, take: number): { page: number; pageSize: number; skipWithinPage: number } {
        // The wire carries int32 values and the .NET client types skip and take as int, so out-of-range input is refused.
        for (const [name, value] of [['skip', skip], ['take', take]] as const) {
            if (!Number.isInteger(value) || value < minInt32 || value > maxInt32) {
                throw new RangeError(`The ${name} must be an integer between ${minInt32} and ${maxInt32}.`);
            }
        }

        if (take <= 0) {
            return { page: 0, pageSize: unlimitedPageSize, skipWithinPage: 0 };
        }

        const page = skip > 0 ? Math.floor(skip / take) : 0;
        const skipWithinPage = skip % take;

        return { page, pageSize: take, skipWithinPage };
    }

    private deserialize<TReadModel>(readModelType: Constructor<TReadModel>, json: string): TReadModel {
        return deserializeReadModel(readModelType, json);
    }
}
