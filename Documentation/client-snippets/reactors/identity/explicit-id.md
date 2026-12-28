```typescript
import { reactor } from '@cratis/chronicle';

// For an already deployed reactor, use its existing stored observer id here.
@reactor('MyApp.Orders.SendWelcomeEmail')
class SendWelcomeEmail {
    // Keep the existing event handlers unchanged.
}
```
