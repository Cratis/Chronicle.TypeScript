// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, handles, reducer } from '../../index.js';
import { resolveReducerTarget } from '../resolveReducerTarget.js';

chai.should();

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

class State {}

@reducer('external-reducer', undefined, State)
class ExternalReducer {
    @handles(ExternalEvent)
    onExternal() { return new State(); }
}

describe('when resolving the management target of a reducer that handles external events', () => {
    let target: ReturnType<typeof resolveReducerTarget>;
    beforeEach(() => { target = resolveReducerTarget(ExternalReducer, new Map(), [ExternalReducer], [ExternalEvent], 'store'); });

    it('should target the external store inbox', () => {
        target.eventSequenceId.should.equal('inbox-other');
    });
});
