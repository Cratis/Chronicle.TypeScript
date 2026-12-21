// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { DefaultClientArtifactsProvider } from '../../../artifacts/DefaultClientArtifactsProvider.js';
import { occurrenceHandler, trigger } from '../../index.js';

chai.should();

@trigger('order-placed')
class OrderPlaced {}

@occurrenceHandler(OrderPlaced)
class OrderPlacedHandler { handle() {} }

describe('when discovering a valid set of legacy-decorated artifacts', () => {
    it('should include the trigger and handler in the default provider', () => {
        DefaultClientArtifactsProvider.default.triggers.should.include(OrderPlaced);
        DefaultClientArtifactsProvider.default.occurrenceHandlers.should.include(OrderPlacedHandler);
    });
});
