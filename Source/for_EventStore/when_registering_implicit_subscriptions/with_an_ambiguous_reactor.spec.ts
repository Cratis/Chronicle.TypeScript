// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it } from 'vitest';
import { MultipleEventStoresDefined } from '../../index.js';
import { AmbiguousReactor, an_event_store } from './given/an_event_store.js';

chai.should();

describe('when registering a reactor that handles events from multiple stores', () => {
    let context: ReturnType<typeof an_event_store>;
    let failure: unknown;
    beforeEach(async () => {
        context = an_event_store(AmbiguousReactor);
        failure = await context.store.registerArtifacts().catch((error: unknown) => error);
    });
    afterEach(() => context.store.disposeObservations());

    it('should reject the registration as ambiguous', () => {
        (failure instanceof MultipleEventStoresDefined).should.be.true;
    });

    it('should not add any subscriptions', () => {
        context.add.mock.calls.should.be.empty;
    });

    it('should not register event types', () => {
        context.registerEventTypes.mock.calls.should.be.empty;
    });
});
