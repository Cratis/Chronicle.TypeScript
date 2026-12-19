```typescript
import { IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

class CamelCasingUser {
    // These names already match the event fields.
    @field(String) firstName = '';
    @field(String) lastName = '';
    @field(String) emailAddress = '';
    @field(Date) registrationDate = new Date(0);
}

@projection('', CamelCasingUser)
class CamelCasingUserProjection implements IProjectionFor<CamelCasingUser> {
    define(builder: IProjectionBuilderFor<CamelCasingUser>): void {
        // Automatic mapping matches the camelCase names already declared on both types.
        builder.from(CamelCasingUserRegistered);
    }
}
```
