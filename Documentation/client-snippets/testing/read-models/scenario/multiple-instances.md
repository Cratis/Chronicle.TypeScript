```typescript
import { eventType, fromEvent, join, setFrom } from '@cratis/chronicle';
import { ReadModelScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestingScenarioJoinCustomerRegistered {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

@eventType()
class TestingScenarioJoinOrderPlaced {
    @field(String) readonly customerId: string;
    constructor(customerId: string) { this.customerId = customerId; }
}

@fromEvent(TestingScenarioJoinOrderPlaced)
class TestingScenarioJoinedOrder {
    @field(String) id = '';
    @field(String) @setFrom(TestingScenarioJoinOrderPlaced) customerId = '';
    @field(String) @join(TestingScenarioJoinCustomerRegistered, 'customerId', 'name') customerName = '';
}

async function shouldReadTheIntendedJoinedOrder() {
    const scenario = new ReadModelScenario(TestingScenarioJoinedOrder, {
        eventTypes: [TestingScenarioJoinCustomerRegistered, TestingScenarioJoinOrderPlaced], reducers: [], projections: []
    });
    scenario.given.forEventSource('customer-1').events(new TestingScenarioJoinCustomerRegistered('Ada'));
    scenario.given.forEventSource('order-1').events(new TestingScenarioJoinOrderPlaced('customer-1'));
    scenario.given.forEventSource('order-2').events(new TestingScenarioJoinOrderPlaced('customer-1'));

    const order = await scenario.instanceForEventSourceId('order-2');
    if (order?.id !== 'order-2' || order.customerName !== 'Ada') {
        throw new Error('Expected order-2 with its joined customer name');
    }
}
```
