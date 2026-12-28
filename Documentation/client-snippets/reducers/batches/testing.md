```typescript
import { field } from '@cratis/fundamentals';
import { BatchContext, EventBatch, eventType, observes, reducer } from '@cratis/chronicle';
import { ReadModelScenario } from '@cratis/chronicle/testing';

@eventType()
class BatchTestingSeatsAdded {
    @field(Number) seats: number;
    constructor(seats: number = 0) { this.seats = seats; }
}

@eventType()
class BatchTestingSeatsRemoved {
    @field(Number) seats: number;
    constructor(seats: number = 0) { this.seats = seats; }
}

class BatchTestingVenue {
    @field(Number) seats = 0;
}

@reducer('batch-testing-venue', undefined, BatchTestingVenue)
class BatchTestingVenueReducer {
    @observes(BatchTestingSeatsAdded)
    @observes(BatchTestingSeatsRemoved)
    reduce(events: EventBatch, current: BatchTestingVenue | undefined, _context: BatchContext): BatchTestingVenue {
        return events.events.reduce((venue, entry) => {
            if (entry.is(BatchTestingSeatsAdded)) return { seats: venue.seats + entry.event.seats };
            if (entry.is(BatchTestingSeatsRemoved)) return { seats: venue.seats - entry.event.seats };
            return venue;
        }, current ?? { seats: 0 });
    }
}

const venueScenario = new ReadModelScenario(BatchTestingVenue, {
    eventTypes: [BatchTestingSeatsAdded, BatchTestingSeatsRemoved],
    reducers: [BatchTestingVenueReducer], projections: []
});
venueScenario.given.forEventSource('venue-1').events(new BatchTestingSeatsAdded(100), new BatchTestingSeatsRemoved(20));
const venue = await venueScenario.instance;
if (venue?.seats !== 80) throw new Error('Expected the batch to fold to 80 seats');
```
