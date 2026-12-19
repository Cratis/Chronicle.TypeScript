```typescript
import { ChronicleClient, ChronicleOptions, IClientArtifactsProvider } from '@cratis/chronicle';

// The event types and reactor are defined in the preceding shipment example.
function shipmentCollectionClient(): ChronicleClient {
    const artifacts: IClientArtifactsProvider = {
        eventTypes: [AppendCollectionOrderPlaced, AppendCollectionShipmentScheduled],
        reactors: [AppendCollectionShipmentReactor],
        readModels: [], reducers: [], seeders: [], constraints: [], projections: [],
        webhooks: [], eventTypeMigrations: [], globalForHandlers: []
    };
    // Connect to a local development kernel with only these test artifacts.
    return new ChronicleClient(ChronicleOptions.development({ clientArtifactsProvider: artifacts }));
}
```
