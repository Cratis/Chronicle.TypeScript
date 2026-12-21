// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { trigger, TriggerNotValid } from '../../index.js';
import { an_event_store } from '../given/an_event_store.js';

@trigger('order-placed')
class OrderPlaced {}

describe('when the kernel refuses trigger registration', () => {
    it('should preserve the kernel errors in the trigger failure', async () => {
        const { store, kernel } = an_event_store();
        kernel.registration = { Registered: false, Errors: ['first kernel error', 'second kernel error'] };
        const failure = await store.registerArtifacts().catch((error: unknown) => error);
        expect(failure).toBeInstanceOf(TriggerNotValid);
        expect((failure as Error).message.split('\n')).toEqual(kernel.registration.Errors);
    });
});
