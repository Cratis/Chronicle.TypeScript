```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// TestSliceBookAdded is defined in the append example.
async function shouldRejectDuplicateIsbn() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestSliceBookAdded] } });
    const isbn = '978-0135957059';
    await scenario.given.forEventSource('book-1').events(new TestSliceBookAdded('The Pragmatic Programmer', isbn));

    const result = await scenario.eventLog.append('book-2',
        new TestSliceBookAdded('The Pragmatic Programmer, 2nd ed.', isbn));

    if (result.isSuccess || !result.constraintViolations.some(violation => violation.constraintId === 'TestSliceUniqueIsbn')) {
        throw new Error('Expected the duplicate ISBN to be rejected');
    }
}
```
