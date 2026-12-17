// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it } from 'vitest';
import { an_event_store, subscription } from './given/an_event_store.js';

chai.should();

describe('when registering an external reactor', () => {
    let context: ReturnType<typeof an_event_store>;
    beforeEach(async () => {
        context = an_event_store();
        await context.store.registerArtifacts();
    });
    afterEach(() => context.store.disposeObservations());

    it('should add an event type subscription to the source store', () => {
        context.add.mock.calls.should.deep.equal([[subscription]]);
    });

    it('should add the subscription before observing the inbox', () => {
        context.add.mock.invocationCallOrder[0].should.be.lessThan(context.observe.mock.invocationCallOrder[0]);
    });
});
