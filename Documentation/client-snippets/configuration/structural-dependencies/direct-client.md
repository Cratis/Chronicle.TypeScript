```typescript
import { ChronicleClient, ChronicleOptions, IClientArtifactsProvider, type IChronicleLogger } from '@cratis/chronicle';

function createStructuralDependenciesClient(
    connectionString: string,
    artifactsProvider: IClientArtifactsProvider,
    logger: IChronicleLogger
): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        clientArtifactsProvider: artifactsProvider,
        logger
    }));
}
```
