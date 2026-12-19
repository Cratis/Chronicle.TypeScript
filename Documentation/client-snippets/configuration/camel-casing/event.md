```typescript
import { eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class CamelCasingUserRegistered {
    // Declare the serialized field names directly in TypeScript.
    @field(String) readonly firstName: string;
    @field(String) readonly lastName: string;
    @field(String) readonly emailAddress: string;
    @field(Date) readonly registrationDate: Date;

    constructor(firstName: string, lastName: string, emailAddress: string, registrationDate: Date) {
        this.firstName = firstName;
        this.lastName = lastName;
        this.emailAddress = emailAddress;
        this.registrationDate = registrationDate;
    }
}
```
