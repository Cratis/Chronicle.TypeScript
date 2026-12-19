```typescript
import { constraint, eventType, IConstraint, IConstraintBuilder } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ConstraintsUniqueMessageCallbackProjectCreated {
    @field(String) readonly name: string;

    constructor(name: string) {
        this.name = name;
    }
}

@constraint()
class ConstraintsUniqueMessageCallbackProjectName implements IConstraint {
    define(builder: IConstraintBuilder): void {
        // Use a template to read the violation detail in TypeScript, not a callback.
        builder.unique(unique => unique
            .on(ConstraintsUniqueMessageCallbackProjectCreated, event => event.name)
            .withMessage("A project named '{PropertyValue}' already exists."));
    }
}
```
