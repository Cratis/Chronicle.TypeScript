```typescript
import { ChronicleClient, ChronicleOptions, IClientArtifactsProvider } from '@cratis/chronicle';

// The uniqueness constraint is declared on the follow-up event type.
function uniqueValueCollectionClient(): ChronicleClient {
    const artifacts: IClientArtifactsProvider = {
        eventTypes: [AppendCollectionUniqueValueRecorded, AppendCollectionUniqueValueFollowUp],
        reactors: [AppendCollectionUniqueValueReactor],
        readModels: [], reducers: [], seeders: [], constraints: [], projections: [],
        webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
    return new ChronicleClient(ChronicleOptions.development({ clientArtifactsProvider: artifacts }));
}
```
