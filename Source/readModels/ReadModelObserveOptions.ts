// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Options for observing the collection of a read model. */
export interface ReadModelObserveOptions {
    /** Stops the observation and closes its stream when aborted. */
    readonly signal?: AbortSignal;
}
