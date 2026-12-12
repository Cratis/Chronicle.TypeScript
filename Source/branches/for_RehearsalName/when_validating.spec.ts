// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { InvalidRehearsalName } from '../InvalidRehearsalName.js';
import { RehearsalName } from '../RehearsalName.js';

chai.should();

describe('when validating rehearsal names', () => {
    it.each(['Staging', 's', 'Partner-Test-2', `A${'b'.repeat(31)}`])('should accept "%s"', name => RehearsalName.isValid(name).should.be.true);

    it.each(['', '2nd', '-staging', 'Sta ging', 'Staging~1', 'Stage_1', `A${'b'.repeat(32)}`])('should refuse "%s"', name =>
        RehearsalName.isValid(name).should.be.false);

    it.each(['Production', 'production', 'Main', 'MAIN'])('should refuse the reserved name "%s" in any case', name =>
        RehearsalName.isValid(name).should.be.false);

    it('should throw when ensuring an invalid name', () =>
        chai.expect(() => RehearsalName.ensureValid('Main')).to.throw(InvalidRehearsalName));

    it('should compare names ignoring case', () => new RehearsalName('Staging').equals('staging').should.be.true);
});
