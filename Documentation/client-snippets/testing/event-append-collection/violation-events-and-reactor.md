```typescript
import { EventContext, ReactorServices, eventType, handles, reactor, unique } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType('append-collection-unique-value-recorded')
class AppendCollectionUniqueValueRecorded {
    @field(String) readonly uniqueValue: string;
    constructor(uniqueValue: string) { this.uniqueValue = uniqueValue; }
}

@eventType('append-collection-unique-value-follow-up')
class AppendCollectionUniqueValueFollowUp {
    @field(String) @unique('AppendCollectionUniqueFollowUpValue') readonly uniqueValue: string;
    constructor(uniqueValue: string) { this.uniqueValue = uniqueValue; }
}

@reactor('append-collection-unique-value')
class AppendCollectionUniqueValueReactor {
    @handles(AppendCollectionUniqueValueRecorded)
    async uniqueValueRecorded(event: AppendCollectionUniqueValueRecorded, context: EventContext, services: ReactorServices) {
        await services.eventStore.eventLog.append(context.eventSourceId, new AppendCollectionUniqueValueFollowUp(event.uniqueValue));
    }
}
```
