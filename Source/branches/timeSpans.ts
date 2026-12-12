// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { TimeSpanScale, type TimeSpan } from '@cratis/chronicle.contracts';

const ticksPerMillisecond = 10_000;

const millisecondsPerUnit: Partial<Record<TimeSpanScale, number>> = {
    [TimeSpanScale.DAYS]: 86_400_000,
    [TimeSpanScale.HOURS]: 3_600_000,
    [TimeSpanScale.MINUTES]: 60_000,
    [TimeSpanScale.SECONDS]: 1_000,
    [TimeSpanScale.MILLISECONDS]: 1
};

/**
 * Converts milliseconds to the .NET time span the kernel takes, in ticks so that no precision is lost.
 * @param milliseconds - The duration in milliseconds.
 * @returns The wire {@link TimeSpan}.
 */
export function toTimeSpan(milliseconds: number): TimeSpan {
    return { value: BigInt(Math.round(milliseconds * ticksPerMillisecond)), scale: TimeSpanScale.TICKS };
}

/**
 * Converts a .NET time span from the kernel, in any scale, to milliseconds.
 * @param timeSpan - The wire {@link TimeSpan}.
 * @returns The duration in milliseconds; zero when there is none, and infinite for the minimum and maximum values.
 */
export function fromTimeSpan(timeSpan: TimeSpan | undefined): number {
    if (!timeSpan) return 0;
    if (timeSpan.scale === TimeSpanScale.MINMAX) {
        return timeSpan.value < 0n ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
    }
    if (timeSpan.scale === TimeSpanScale.TICKS) {
        return Number(timeSpan.value) / ticksPerMillisecond;
    }
    return Number(timeSpan.value) * (millisecondsPerUnit[timeSpan.scale] ?? 0);
}
