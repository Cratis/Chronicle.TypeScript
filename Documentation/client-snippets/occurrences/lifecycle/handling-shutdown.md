```typescript
import { ChronicleClient, OccurrenceContext, Shutdown, occurrenceHandler } from '@cratis/chronicle';

@occurrenceHandler(Shutdown)
class StopAcceptingWork {
    handle(_trigger: Shutdown, context: OccurrenceContext): void {
        if (context.signal.aborted) return;
        // Stop accepting new work. This handler can run more than once.
    }
}

async function finishPerProcessActivation(client: ChronicleClient, signal: AbortSignal): Promise<void> {
    try {
        await client.stopActivation(signal);
    } finally {
        client.dispose();
    }
}
```
