```typescript
import { eventType, unique } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestingAssertionsAuthorRegistered {
    @field(String) @unique('TestingAssertionsUniqueAuthorName') readonly name: string;
    constructor(name: string) { this.name = name; }
}

async function shouldRegisterAuthor() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingAssertionsAuthorRegistered] } });
    const result = await scenario.eventLog.append('author-1', new TestingAssertionsAuthorRegistered('Jane Smith'));
    if (!result.isSuccess) throw new Error('Expected the author to be registered');
}
```
