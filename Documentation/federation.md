---
title: Federation
description: Enroll kernels and manage hosted federation policies with the Chronicle TypeScript client.
---

Use `client.federation` to issue an enrollment on the authority kernel or to let an application enroll its own kernel. Use `client.federationPolicies` to control what an acceptor kernel may send to or receive from a subject. These operations act on the kernel each client is connected to, not on an event store. Enrollment administration and policy management require `chronicle.federation.manage`. Redeeming a code, configuring the dial link and reading enrollment status require `chronicle.federation.enroll` on the enrolling kernel. Administrators have both capabilities.

For authority, peer and transport setup, see [Federation configuration](/chronicle/hosting/configuration/federation/).

## Enroll a kernel

On the authority, create a single-use, expiring code for the subject. Hand it over through a secure channel. The enrolling application redeems it against its own kernel, not against the authority.

```ts
import type { ChronicleClient } from '@cratis/chronicle';

async function issueCode(authority: ChronicleClient, deliverSecurely: (code: string) => Promise<void>) {
    const enrollment = await authority.federation.create('acme');
    await deliverSecurely(enrollment.code);
}

async function enroll(peer: ChronicleClient, codeReceivedSecurely: string) {
    await peer.federation.redeem(codeReceivedSecurely);
    return peer.federation.getStatus();
}
```

The kernel returns the code only from `create`, not when listing enrollments. The result hides it in `toString()` and Node.js inspection. Do not log the `.code` property, spread the result into logs, or serialize it for diagnostics: the code remains available to callers for handoff.

## Set a subject policy and read link status

Directions are relative to the acceptor. `AcceptorInbound` allows events from the peer into the named local event store and namespace. `set` changes one direction; `suspend` pauses the subject's policy without removing it.

```ts
import type { ChronicleClient } from '@cratis/chronicle';
import { FederationDirection } from '@cratis/chronicle/federation';

async function allowInbound(acceptor: ChronicleClient) {
    await acceptor.federationPolicies.set('acme', {
        direction: FederationDirection.AcceptorInbound,
        eventStore: 'orders',
        namespace: 'acme',
        allPublic: false,
        eventTypes: ['OrderPlaced']
    });
    return acceptor.federationPolicies.getLinks();
}

async function pauseSubject(acceptor: ChronicleClient) {
    await acceptor.federationPolicies.suspend('acme');
}
```

A command the kernel rejects in its response throws `ChronicleCallFailed`; transport failures still throw separately. The client does not automatically resend federation calls. If a write fails in transit, check the kernel's state before deciding whether to repeat it.

## Configure the dial link

On the enrolled kernel, call `configureDial` to set where events from the authority land and what the kernel serves back, without restarting. An enabled `Federation:Dial` configuration on the kernel takes precedence over settings from this call.

```ts
import type { ChronicleClient } from '@cratis/chronicle';

async function configureDial(peer: ChronicleClient) {
    await peer.federation.configureDial('orders', 'authority', {
        namespace: 'warehouse',
        serveEventTypes: ['OrderPlaced']
    });
}
```

The second argument is the logical source name that local subscriptions use to refer to the authority. The optional `FederationDialOptions` object accepts `namespace` (defaults to `Default`), `serve` (defaults to `true`), `serveEventTypes`, and the RPC cancellation `signal`. When serving is enabled, an omitted or empty event-type list serves all public event types.
