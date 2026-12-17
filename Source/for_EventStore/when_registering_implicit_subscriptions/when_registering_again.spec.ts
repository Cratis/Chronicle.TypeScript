// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it } from 'vitest';
import { an_event_store, subscription } from './given/an_event_store.js';

chai.should();

describe('when registering artifacts again after a reconnect', () => {
    let context: ReturnType<typeof an_event_store>;
    beforeEach(async () => {
        context = an_event_store();
        await context.store.registerArtifacts();
        await context.store.registerArtifacts('session-lost');
    });
    afterEach(() => context.store.disposeObservations());

    it('should add the same subscription on each registration attempt', () => {
        context.add.mock.calls.should.deep.equal([[subscription], [subscription]]);
    });
});
