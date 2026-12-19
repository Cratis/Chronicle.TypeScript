```typescript
import { field } from '@cratis/fundamentals';

class CamelCasingUserReadModel {
    // These names already match the event fields.
    @field(String) firstName = '';
    @field(String) lastName = '';
    @field(String) emailAddress = '';
    @field(Date) registrationDate = new Date(0);
}
```
