// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The fixture had to start a kernel, but the optional `testcontainers` package is not installed. */
export class TestcontainersNotInstalled extends Error {
    constructor(environmentVariable: string, cause?: unknown) {
        super(
            'ChronicleKernelFixture needs the optional \'testcontainers\' package to start a Chronicle kernel. ' +
            `Install it as a development dependency, set ${environmentVariable} to an already-running kernel, ` +
            'or pass a connectionString or launcher.',
            { cause });
        this.name = 'TestcontainersNotInstalled';
    }
}
