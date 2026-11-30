// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ActivatedArtifact } from '../artifacts/ActivatedArtifact.js';
import type { BatchContext } from '../observation/batches/BatchContext.js';

/** Internal delivery state shared by event and batch processing. */
export interface ReducerDeliveryContext {
    readonly artifact: ActivatedArtifact<Record<string, Function>>;
    readonly context: BatchContext;
}
