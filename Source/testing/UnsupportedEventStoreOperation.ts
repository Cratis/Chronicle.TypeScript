// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** An event store member that has no in-process meaning in {@link EventStoreForTesting}. */
export class UnsupportedEventStoreOperation extends Error {
    constructor(member: string, reason: string) {
        super(`UnsupportedEventStoreOperation: EventStoreForTesting.${member} is not supported in process: ${reason} Use a kernel-backed test.`);
        this.name = 'UnsupportedEventStoreOperation';
    }
}
