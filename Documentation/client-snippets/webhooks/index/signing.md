```typescript
import { IEventStore, WebhookSignatureVerifier, WebhookSigningHeaders } from '@cratis/chronicle';

async function loadWebhookVerifier(store: IEventStore): Promise<WebhookSignatureVerifier> {
    return new WebhookSignatureVerifier(await store.webhooks.getSigningKeys!());
}

function acceptsWebhook(
    verifier: WebhookSignatureVerifier,
    headers: Readonly<Record<string, string | undefined>>, // lower-case HTTP header names
    rawBody: Uint8Array
): boolean {
    return verifier.verify(
        headers[WebhookSigningHeaders.Id],
        headers[WebhookSigningHeaders.Timestamp],
        headers[WebhookSigningHeaders.Signature],
        rawBody
    ).isValid;
}
```
