// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import { RegistrationMode } from '../../RegistrationMode.js';

describe('when configuring a short-lived process', () => {
    it('should default to inline registration without keep-alive', () => {
        const options = ChronicleOptions.forShortLivedProcess('chronicle://localhost:35000');
        expect(options).to.include({ skipKeepAlive: true, registrationMode: RegistrationMode.Inline });
    });
});
