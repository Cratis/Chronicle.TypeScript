```typescript
import { field } from '@cratis/fundamentals';
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { ReadModelScenario } from '@cratis/chronicle/testing';

@eventType()
class TestingScenarioBaselineItemAdded {}

class TestingScenarioBaselineCount {
    @field(String) id = '';
    @field(Number) count = 0;
}

@projection('testing-scenario-baseline-count', TestingScenarioBaselineCount)
class TestingScenarioBaselineProjection implements IProjectionFor<TestingScenarioBaselineCount> {
    define(builder: IProjectionBuilderFor<TestingScenarioBaselineCount>): void {
        // Set the baseline on the projection rather than on the scenario constructor.
        builder.noAutoMap()
            .withInitialValues(() => ({ id: '', count: 10 }))
            .from(TestingScenarioBaselineItemAdded, from => from.increment(model => model.count));
    }
}

const baselineScenario = new ReadModelScenario(TestingScenarioBaselineCount, {
    eventTypes: [TestingScenarioBaselineItemAdded],
    reducers: [],
    projections: [TestingScenarioBaselineProjection]
});
baselineScenario.given.forEventSource('item-1').events(new TestingScenarioBaselineItemAdded());
const baselineCount = await baselineScenario.instance;
if (baselineCount?.count !== 11) throw new Error('Expected a count of 11');
```
