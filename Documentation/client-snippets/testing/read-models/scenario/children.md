```typescript
import { childrenFrom, eventType, fromEvent } from '@cratis/chronicle';
import { ReadModelScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestingScenarioTimesheetStarted {
    @field(String) readonly year: string;
    constructor(year: string) { this.year = year; }
}

@eventType()
class TestingScenarioDayRecorded {
    @field(String) readonly day: string;
    @field(String) readonly summary: string;
    constructor(day: string, summary: string) {
        this.day = day;
        this.summary = summary;
    }
}

class TestingScenarioTimesheetDay {
    @field(String) day = '';
    @field(String) summary = '';
}

@fromEvent(TestingScenarioTimesheetStarted)
class TestingScenarioTimesheet {
    @field(String) id = '';
    @field(String) year = '';
    @childrenFrom(TestingScenarioDayRecorded, { childType: TestingScenarioTimesheetDay, key: 'day', identifiedBy: 'day' })
    days: TestingScenarioTimesheetDay[] = [];
}

async function shouldProjectRecordedDays() {
    const scenario = new ReadModelScenario(TestingScenarioTimesheet, {
        eventTypes: [TestingScenarioTimesheetStarted, TestingScenarioDayRecorded], reducers: [], projections: []
    });
    // This scenario shape uses plain strings, including the child key.
    scenario.given.forEventSource('timesheet-1').events(
        new TestingScenarioTimesheetStarted('2026'),
        new TestingScenarioDayRecorded('2026-06-01', 'Planning'),
        new TestingScenarioDayRecorded('2026-06-02', 'Delivery')
    );

    const timesheet = await scenario.instance;
    if (timesheet?.days.length !== 2 ||
        !timesheet.days.some(day => day.day === '2026-06-01' && day.summary === 'Planning')) {
        throw new Error('Expected two distinct days, including the planning day');
    }
}
```
