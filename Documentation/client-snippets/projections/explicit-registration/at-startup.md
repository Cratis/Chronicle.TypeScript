```typescript
import { ChronicleClient, ChronicleOptions, eventType, IClientArtifactsProvider, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class StartupProjectionStockReceived {
    @field(Number) quantity = 0;
}

@eventType()
class StartupProjectionStockPicked {
    @field(Number) quantity = 0;
}

class StartupProjectionWarehouseStock {
    @field(Number) quantity = 0;
}

@projection('startup-warehouse-stock', StartupProjectionWarehouseStock)
class StartupWarehouseStockProjection implements IProjectionFor<StartupProjectionWarehouseStock> {
    define(builder: IProjectionBuilderFor<StartupProjectionWarehouseStock>): void {
        builder
            .from(StartupProjectionStockReceived, from => from.add(model => model.quantity).with(event => event.quantity))
            .from(StartupProjectionStockPicked, from => from.subtract(model => model.quantity).with(event => event.quantity));
    }
}

function createStartupProjectionClient(connectionString: string): ChronicleClient {
    // Supply the projection class in the client artifact catalog rather than registering a builder callback.
    const clientArtifactsProvider: IClientArtifactsProvider = {
        eventTypes: [StartupProjectionStockReceived, StartupProjectionStockPicked],
        readModels: [StartupProjectionWarehouseStock],
        projections: [StartupWarehouseStockProjection],
        reactors: [],
        reducers: [],
        seeders: [],
        constraints: [],
        webhooks: [],
        eventTypeMigrations: [],
        globalForHandlers: []
    };
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, { clientArtifactsProvider }));
}
```
