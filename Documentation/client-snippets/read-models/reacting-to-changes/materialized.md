```typescript
import { IEventStore } from '@cratis/chronicle';

async function reactToMaterializedAccounts(
    store: IEventStore,
    onAdded: (account: ReactingAccount) => Promise<void>,
    signal: AbortSignal
): Promise<void> {
    // Compare snapshots, treating every account in the first snapshot as newly visible.
    let previousIds = new Set<string>();
    for await (const accounts of store.readModels.observe(ReactingAccount, undefined, { signal })) {
        for (const account of accounts) {
            if (signal.aborted) return;
            if (!previousIds.has(account.id)) await onAdded(account);
        }
        previousIds = new Set(accounts.map(account => account.id));
    }
}
```
