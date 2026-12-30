---
title: Run integration specs against a Chronicle kernel
description: Use ChronicleKernelFixture to give integration specs a connected client and event store on a real Chronicle kernel, either already running or started in a container.
---

# Run integration specs against a Chronicle kernel

The [in-process scenarios](testing.md) cover a narrow, fixture-backed subset of Chronicle. When a spec depends on what only the kernel does, such as persisted reads, observer scheduling, migrations, or compliance, run it against a real kernel. `ChronicleKernelFixture` from `@cratis/chronicle/testing/kernel` connects a client to a kernel, opens an event store, and cleans up afterwards.

```typescript
import { afterAll, beforeAll, it } from 'vitest';
import { ChronicleKernelFixture } from '@cratis/chronicle/testing/kernel';

let fixture: ChronicleKernelFixture;

beforeAll(async () => {
    fixture = await ChronicleKernelFixture.start({
        client: { clientArtifactsProvider: myArtifacts, discoveryPatterns: [] }
    });
}, 180_000);

afterAll(() => fixture?.stop());

it('should accept the order', async () => {
    const result = await fixture.eventStore.eventLog.append('order-1', new OrderPlaced('book'));
    if (!result.isSuccess) throw new Error('Expected the append to succeed');
});
```

## Which kernel the fixture uses

The fixture picks the first of:

1. The `connectionString` option.
2. The `CHRONICLE_INTEGRATION_CONNECTION_STRING` environment variable (or the variable named by `connectionStringEnvironmentVariable`). An empty value counts as unset.
3. A kernel it starts itself, from `cratis/chronicle:19.283.0-development` by default, matching the primary CI kernel. Set `image` to use a different version.

`fixture.ownsKernel` tells you whether the fixture started the kernel. `fixture.connectionString` is redacted for diagnostics; use `fixture.client` and `fixture.eventStore` to interact with the kernel. `stop()` always disposes the client, but stops the kernel only if the fixture started it; an already-running kernel keeps running. Calling `stop()` again does nothing.

For any kernel, the fixture gives the client up to `startupTimeoutMs` (120 seconds by default) to open the event store. This is separate from the health-check timeout for a new container. On a client startup timeout, the fixture disposes its client and stops any kernel it started.

Each fixture opens a uniquely named event store unless you pass `eventStore`, so parallel spec files do not see each other's events. Pass `namespace` to open the store in a specific namespace.

## Starting a kernel needs Docker and testcontainers

To start a kernel, the fixture uses the [`testcontainers`](https://node.testcontainers.org) package, which is an **optional** peer dependency. Install it as a development dependency only where you want the fixture to start kernels:

```shell
yarn add --dev testcontainers@^11
```

Importing the fixture never loads `testcontainers` or needs Docker; the package is loaded only when the fixture has to start a kernel. If it is missing, `start()` rejects with `TestcontainersNotInstalled`. Install the package, or point the environment variable at a running kernel.

The started container publishes the kernel's port 35000 on a random host port bound to `127.0.0.1` on the Docker host. Use a local Docker daemon for this mode; for a remote kernel, configure its connection string or use a custom launcher. The fixture waits up to `startupTimeoutMs` (120 seconds by default) for `/health` to answer and connects with the development image's built-in client credentials. It maps `host.docker.internal` to the host, so the kernel can reach webhook receivers, and HTTP or gRPC external services acting as a read model or reducer store, in the test process. A kernel you start yourself needs `--add-host=host.docker.internal:host-gateway` for the same.

If Testcontainers fails to start a container after reporting that it was created, the fixture's launcher attempts to remove it immediately.

To start the kernel some other way, for example with Docker Compose, pass a `launcher`. It receives the image and startup timeout, and returns the kernel's `connectionString` and a `stop()` function that the fixture calls in `stop()`.

## When starting fails

If reading a started kernel's connection string or opening the event store fails, the fixture disposes any client it created, stops any kernel it started, and rethrows the original error. If stopping the kernel also fails, it rejects with an `AggregateError` that holds both errors, so a leaked container is not hidden.
