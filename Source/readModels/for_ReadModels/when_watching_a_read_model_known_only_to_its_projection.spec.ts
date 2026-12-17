// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import type { ChronicleConnection } from '../../connection/index.js';
import { a_kernel_stream } from '../for_ReadModelWatcher/given/a_kernel_stream.js';
import { ReadModels, type ProjectionReadModelBinding } from '../ReadModels.js';

class InferredModel {
    id = '';
}

describe('when a watcher of a read model only its projection knows reopens after the projection is accepted on another sequence', () => {
    const lifecycle = new ConnectionLifecycle();
    const watch = vi.fn((_request: { EventSequenceId: string }, options?: { signal: AbortSignal }) => {
        const stream = new a_kernel_stream();
        options?.signal.addEventListener('abort', () => stream.end(), { once: true });
        return stream;
    });
    let binding: ProjectionReadModelBinding = {
        projectionId: 'inferred-projection', readModelIdentifier: 'inferred-model', eventSequenceId: 'first-sequence', isActive: true, isRuntime: false
    };
    const artifacts = { readModels: [], projections: [], reducers: [], eventTypes: [] } as unknown as IClientArtifactsProvider;
    const connection = { readModels: { watch } } as unknown as ChronicleConnection;
    const readModels = new ReadModels('store', 'tenant', connection, artifacts, 'sink', undefined, undefined, lifecycle, undefined, () => binding);
    afterEach(() => readModels.dispose());

    it('should open the new stream on the sequence the kernel accepted last', async () => {
        await lifecycle.connected(error => { throw error; });
        readModels.createWatcher(InferredModel, { resume: true });
        binding = { ...binding, eventSequenceId: 'second-sequence' };
        await lifecycle.disconnected(error => { throw error; });
        await lifecycle.connected(error => { throw error; });

        expect(watch.mock.calls.map(([request]) => request.EventSequenceId)).toEqual(['first-sequence', 'second-sequence']);
    });
});
