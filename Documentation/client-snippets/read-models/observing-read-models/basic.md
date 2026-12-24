```typescript
import { IEventStore } from '@cratis/chronicle';

// The caller aborts the signal when the list is no longer needed.
async function subscribeToOrders(store: IEventStore, signal: AbortSignal): Promise<void> {
    const watcher = store.readModels.createWatcher(Order, { signal });
    try {
        for await (const changeset of watcher) {
            console.log(`Changed: ${changeset.key}`);
        }
    } finally {
        watcher.dispose();
    }
}
```
