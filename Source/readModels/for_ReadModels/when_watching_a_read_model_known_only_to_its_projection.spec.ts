// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import type { ChronicleConnection } from '../../connection/index.js';
import { a_kernel_stream } from '../for_ReadModelWatcher/given/a_kernel_stream.js';
import { ReadModels, type ProjectionReadModelBinding } from '../ReadModels.js';

class InferredModel {
    id = '';
}

describe('when a watcher of a read model only its projection knows reopens after its binding changed', () => {
    let lifecycle: ConnectionLifecycle;
    let watch: ReturnType<typeof vi.fn>;
    let binding: ProjectionReadModelBinding;
    let readModels: ReadModels;

    beforeEach(async () => {
        lifecycle = new ConnectionLifecycle();
        watch = vi.fn((_request: { EventSequenceId: string }, options?: { signal: AbortSignal }) => {
            const stream = new a_kernel_stream();
            options?.signal.addEventListener('abort', () => stream.end(), { once: true });
            return stream;
        });
        binding = {
            projectionId: 'inferred-projection', readModelIdentifier: 'inferred-model', eventSequenceId: 'first-sequence', isActive: true, isRuntime: false
        };
        const artifacts = { readModels: [], projections: [], reducers: [], eventTypes: [] } as unknown as IClientArtifactsProvider;
        const connection = { readModels: { watch } } as unknown as ChronicleConnection;
        readModels = new ReadModels('store', 'tenant', connection, artifacts, 'sink', undefined, undefined, lifecycle, undefined, () => binding);
        await lifecycle.connected(error => { throw error; });
        readModels.createWatcher(InferredModel, { resume: true });
    });
    afterEach(() => readModels.dispose());

    async function reopened(): Promise<string[]> {
        await lifecycle.disconnected(error => { throw error; });
        await lifecycle.connected(error => { throw error; });
        return watch.mock.calls.map(([request]) => (request as { ReadModelIdentifier: string; EventSequenceId: string }))
            .map(request => `${request.ReadModelIdentifier}@${request.EventSequenceId}`);
    }

    it('should open the new stream on the sequence the kernel accepted last for the same projection', async () => {
        binding = { ...binding, eventSequenceId: 'second-sequence' };

        expect(await reopened()).toEqual(['inferred-model@first-sequence', 'inferred-model@second-sequence']);
    });

    it('should keep the sequence it watched when another projection now maintains the read model', async () => {
        binding = { projectionId: 'runtime-projection', readModelIdentifier: 'alternate-model', eventSequenceId: 'event-log', isActive: true, isRuntime: true };

        expect(await reopened()).toEqual(['inferred-model@first-sequence', 'inferred-model@first-sequence']);
    });
});
