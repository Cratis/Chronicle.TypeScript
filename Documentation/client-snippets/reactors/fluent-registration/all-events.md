```typescript
import { IEventStore } from '@cratis/chronicle';

interface FluentReactorAuditTrail {
    record(eventSourceId: string, event: unknown): Promise<void>;
}

async function registerAuditReactor(store: IEventStore, auditTrail: FluentReactorAuditTrail): Promise<void> {
    // subscribe covers the event types known when the definition is built, not future types.
    const definition = store.reactors.define('audit-trail', reactor => reactor
        .subscribe((event, context) => auditTrail.record(context.eventSourceId, event)));

    console.log(definition.id.value, definition.eventTypes.map(type => type.id.value));
    await store.reactors.register(definition);
}
```
