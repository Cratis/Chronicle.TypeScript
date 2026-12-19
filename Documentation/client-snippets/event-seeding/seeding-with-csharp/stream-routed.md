```typescript
import { eventSource, eventStream, eventType, ICanSeedEvents, IEventSeedingBuilder, seeder } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class EvtStreamRoutedOfficeOpened {
    @field(String) readonly city: string;

    constructor(city: string) {
        this.city = city;
    }
}

@eventSource({ name: 'Company' })
@eventStream('Offices')
class EvtStreamRoutedCompany {}

@seeder()
class EvtStreamRoutedSeeder implements ICanSeedEvents {
    seed(builder: IEventSeedingBuilder): void {
        builder.for('company-123', [
            new EvtStreamRoutedOfficeOpened('Oslo')
        ], { eventStreamType: 'Offices', eventStreamId: 'office-1', eventSourceType: 'Company' });

        builder.forNamespace('tenant-a').forEvents([{
            eventSourceId: 'company-123',
            event: new EvtStreamRoutedOfficeOpened('Bergen'),
            eventSource: EvtStreamRoutedCompany,
            eventStream: 'Offices',
            eventStreamId: 'office-2'
        }]);
    }
}
```
