---
title: Jobs
description: Inspect, stop, resume, and delete Chronicle jobs from TypeScript with eventStore.jobs, and read the steps of a job to see what it is doing.
---

See [Jobs](/chronicle/jobs/) for what a job is. Use `eventStore.jobs` to inspect and control Chronicle jobs in a namespace.

## API

`eventStore.jobs` exposes:

- `stop(jobId)`
- `resume(jobId)`
- `delete(jobId)`
- `getJob(jobId)`
- `getJobs()`
- `getJobSteps(jobId)`

For `jobId`, you can pass:

- `JobId`
- `Guid`
- `string` (guid text)

## Example

```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

const client = new ChronicleClient(ChronicleOptions.development());
const eventStore = await client.getEventStore('MyStore');

const jobId = '94ba2c17-0977-478e-a278-70f6757aac2d';
await eventStore.jobs.stop(jobId);
await eventStore.jobs.resume(jobId);

client.dispose();
```

## Get a single job

`getJob(jobId)` returns `undefined` when the job is not found. This excerpt uses the `eventStore` from the example above, before the client is disposed:

```typescript
const job = await eventStore.jobs.getJob('94ba2c17-0977-478e-a278-70f6757aac2d');
if (!job) {
    console.log('Job not found');
}
```

## List jobs

`getJobs()` returns every job in the event store and namespace that the `eventStore` was created for. Each entry is a `JobSummaryResponse` from `@cratis/chronicle.contracts`. The fields used in this client's integration test are `Id` (a contracts Guid, converted with `fromContractsGuid`), `Type` and `Status`. A replay started with `eventStore.projections.replayForModel(...)` appears with the type `ObserverOperatorCommandJob`.

```typescript
const jobs = await eventStore.jobs.getJobs();
for (const job of jobs) {
    console.log(job.Type, job.Status);
}
```

## Job lifecycle

A job moves through states reported in `Status`, compared against the `JobStatus` enum from `@cratis/chronicle.contracts`. The values the client's own tests rely on are:

| Value | Meaning |
| --- | --- |
| `JobStatus.JOB_STATUS_Running` | The job is executing its steps. |
| `JobStatus.JOB_STATUS_Stopped` | The job was stopped and stays in the list until you resume or delete it. |

Status changes are not instantaneous. After `stop`, poll `getJob` until `Status` is `JOB_STATUS_Stopped` instead of reading it once. Do not stop a job in the instant it starts: wait until it reports `JOB_STATUS_Running` first, otherwise its step can stay running.

A job that completes is removed by the kernel, so `getJob` returns `undefined` for it. Only stopped jobs reliably remain to be listed.

## Stop, resume and delete

`stop`, `resume` and `delete` each return `Promise<void>`. They throw an `Error` when the kernel reports a failure, for example when the job id does not exist.

```typescript
import { JobStatus } from '@cratis/chronicle.contracts';

const jobId = '94ba2c17-0977-478e-a278-70f6757aac2d';

await eventStore.jobs.stop(jobId);

// Wait for the kernel to report the stop.
let job = await eventStore.jobs.getJob(jobId);
while (job?.Status !== JobStatus.JOB_STATUS_Stopped) {
    await new Promise(resolve => setTimeout(resolve, 100));
    job = await eventStore.jobs.getJob(jobId);
}

await eventStore.jobs.resume(jobId);
// Or remove it instead of resuming:
// await eventStore.jobs.delete(jobId);
```

After `delete`, `getJob` eventually returns `undefined`. Add a timeout to any polling loop you write.

Handle an unknown id by catching the error:

```typescript
try {
    await eventStore.jobs.delete('00000000-0000-0000-0000-000000000001');
} catch (error) {
    console.error('Could not delete job', error);
}
```

## Passing a job id

`replayForModel` returns a `JobId`. A `JobId` wraps a `Guid` in its `value` property and prints as the guid text with `toString()`. Create one with `JobId.from(value)`, which accepts a string or a `Guid`. A string that is not a valid guid fails when parsed, before any request is sent.

## Inspect job steps

`getJobSteps(jobId)` returns an array of `JobStepSummaryResponse`, one per step of the job. Each step has a `Status` compared against `JobStepStatus`.

```typescript
import { JobStepStatus } from '@cratis/chronicle.contracts';

const steps = await eventStore.jobs.getJobSteps(jobId);
const allStopped = steps.length > 0
    && steps.every(step => step.Status === JobStepStatus.JOB_STEP_STATUS_Stopped);
```

The kernel updates step status asynchronously, after the job itself reports stopped. Poll the steps as well when you need to know that all work has halted.
