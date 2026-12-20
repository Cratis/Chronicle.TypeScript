// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { CommandResult } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import { a_signing_service } from './given/a_signing_service.js';

describe('when rotating a signing key', () => {
    it.each([
        ['kernel default', undefined, false, 0],
        ['immediate retirement', 0, true, 0],
        ['specified overlap', 90.5, true, 90.5]
    ] as const)('should send the overlap request for %s', async (_name, overlap, useSpecifiedOverlap, seconds) => {
        const context = new a_signing_service();
        context.rotateWebhookSigningKey.mockResolvedValue(CommandResult.fromPartial({ IsAuthorized: true }));
        await context.webhooks.rotateSigningKey(overlap);
        expect(context.rotateWebhookSigningKey).toHaveBeenCalledExactlyOnceWith({
            EventStore: 'store', UseSpecifiedOverlap: useSpecifiedOverlap, OverlapSeconds: seconds
        });
    });
});
