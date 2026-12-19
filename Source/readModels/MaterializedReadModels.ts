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
        const { page, pageSize, localSkip, localTake } = this.toPageParams(skip, take);

        const response = await this._connection.materializedReadModels.getInstances({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ReadModel: readModelIdentifier,
            Page: page,
            PageSize: pageSize
        });

        const instances = response.Instances.slice(localSkip, localSkip + localTake).map(json => this.deserialize(readModelType, json));

        // The kernel releases compliance values before serving instances, so they are returned as received.
        return instances;
    }

    /** @inheritdoc */
    async *observeInstances<TReadModel>(readModelType: Constructor<TReadModel>, skip: number = 0, take: number = defaultTake): AsyncIterable<TReadModel[]> {
        const readModelIdentifier = this.resolveIdentifier(readModelType);
        const { page, pageSize, localSkip, localTake } = this.toPageParams(skip, take);

        for await (const response of this._connection.materializedReadModels.observeInstances({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ReadModel: readModelIdentifier,
            Page: page,
            PageSize: pageSize
        })) {
            yield response.Instances.slice(localSkip, localSkip + localTake).map(json => this.deserialize(readModelType, json));
        }
    }

    private resolveIdentifier<TReadModel>(readModelType: Constructor<TReadModel>): string {
        const metadata = getReadModelMetadata(readModelType);
        return metadata?.id.value ?? readModelType.name;
    }

    /**
     * Translates a skip/take window into the kernel's page-aligned paging plus the local slice that returns exactly
     * that window, as the .NET client's CalculatePaging does. A skip that is not a multiple of take spans two server
     * pages, so a covering range is fetched from the start and sliced locally.
     */
    private toPageParams(skip: number, take: number): { page: number; pageSize: number; localSkip: number; localTake: number } {
        // The wire carries int32 values and the .NET client types skip and take as int, so out-of-range input is refused.
        for (const [name, value] of [['skip', skip], ['take', take]] as const) {
            if (!Number.isInteger(value) || value < minInt32 || value > maxInt32) {
                throw new RangeError(`The ${name} must be an integer between ${minInt32} and ${maxInt32}.`);
            }
        }

        const skipCount = Math.max(0, skip);
        if (take <= 0) {
            return { page: 0, pageSize: unlimitedPageSize, localSkip: skipCount, localTake: Infinity };
        }

        if (skipCount % take === 0) {
            return { page: skipCount / take, pageSize: take, localSkip: 0, localTake: take };
        }

        return { page: 0, pageSize: Math.min(maxInt32, skipCount + take), localSkip: skipCount, localTake: take };
    }

    private deserialize<TReadModel>(readModelType: Constructor<TReadModel>, json: string): TReadModel {
        return deserializeReadModel(readModelType, json);
    }
}
