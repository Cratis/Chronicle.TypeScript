// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ReactorMessage } from '@cratis/chronicle.contracts';
import { afterEach, beforeEach, chai, describe, it } from 'vitest';
import type { IClientArtifactsProvider } from '../../artifacts/index.js';
import type { ChronicleConnection } from '../../connection/index.js';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import type { IEventLog } from '../../eventSequences/IEventLog.js';
import { eventType } from '../../events/eventTypeDecorator.js';
import { reactor } from '../reactor.js';
import { Reactors } from '../Reactors.js';

chai.should();

@eventType('admission-event')
class SomethingHappened {}

@reactor('admitted-reactor')
class Admitted {
    somethingHappened() {}
}

@reactor('refused-reactor')
class Refused {
    somethingHappened() {}
}

describe('when registering reactors that are not admitted', () => {
    let reactors: Reactors;
    let observed: string[];
    let observations: number;

    beforeEach(async () => {
        observed = [];
        observations = 0;
        let expected!: () => void;
        const registered = new Promise<void>(resolve => { expected = resolve; });
        async function* stream(queue: AsyncIterable<ReactorMessage>) {
            const message = (await queue[Symbol.asyncIterator]().next()).value!;
            observed.push(message.Content?.Value0?.Reactor?.ReactorId ?? '');
            expected();
            await new Promise(() => {});
        }
        const observe = (queue: AsyncIterable<ReactorMessage>) => {
            observations++;
            return stream(queue);
        };
        const connection = { reactors: { observe } } as unknown as ChronicleConnection;
        const artifacts = { reactors: [Refused, Admitted], eventTypes: [SomethingHappened] } as unknown as IClientArtifactsProvider;
        reactors = new Reactors(artifacts, connection, 'store', 'Default~main~abcdefghij', new ConnectionLifecycle(), {} as IEventLog);
        reactors.admits = type => type === Admitted;
        await reactors.register();
        await registered;
        await new Promise(resolve => setTimeout(resolve, 0));
    });

    afterEach(() => reactors.dispose());

    it('should observe one reactor', () => observations.should.equal(1));
    it('should observe the admitted reactor', () => observed.should.deep.equal(['admitted-reactor']));
});
