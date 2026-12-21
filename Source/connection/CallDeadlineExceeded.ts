// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError } from 'nice-grpc-common';

/** A unary call expired without a known outcome. The kernel may have committed a write. */
export class CallDeadlineExceeded extends ClientError {
    declare readonly cause: ClientError;

    constructor(
        /** The full gRPC method name. */
        readonly method: string,
        /** The call deadline in milliseconds. */
        readonly deadline: number,
        cause: ClientError
    ) {
        super(method, cause.code, `The call did not complete within ${deadline} ms. Its outcome is unknown: the kernel may have already applied the write.`);
        this.name = 'CallDeadlineExceeded';
        Object.defineProperty(this, 'cause', { value: cause, writable: true, configurable: true });
    }
}
