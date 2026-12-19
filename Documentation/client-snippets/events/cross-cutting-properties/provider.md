```typescript
import { ChronicleClient, ChronicleOptions, Guid, type EventEnrichmentProvider } from '@cratis/chronicle';

const addCrossCuttingEventProperties: EventEnrichmentProvider = content => {
    // The registered schemas for events handled by this client must allow these fields.
    content.something = Guid.create().toString();
    content.someTime = new Date().toISOString();
};

function createClientWithCrossCuttingEventProperties(connectionString: string): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        eventEnrichmentProviders: [addCrossCuttingEventProperties]
    }));
}
```
