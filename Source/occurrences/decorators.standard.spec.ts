// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { DefaultClientArtifactsProvider } from '../artifacts/DefaultClientArtifactsProvider.js';
import { occurrenceHandler, trigger, type IOccurrenceHandler } from './index.js';

@trigger('order-placed')
class OrderPlaced {}

@occurrenceHandler(OrderPlaced)
class OrderPlacedHandler implements IOccurrenceHandler<OrderPlaced> {
    handle(): void {}
}

describe('when declaring an occurrence and handler with standard decorators', () => {
    it('should make both declarations available through the default provider', () => {
        expect(DefaultClientArtifactsProvider.default.triggers).toContain(OrderPlaced);
        expect(DefaultClientArtifactsProvider.default.occurrenceHandlers).toContain(OrderPlacedHandler);
    });
});
