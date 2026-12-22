```typescript
import { constraint, eventType, removeConstraint, IConstraint, IConstraintBuilder } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ConstraintsUniqueEventTypeShiftStarted {
    @field(String) readonly location: string;

    constructor(location: string) {
        this.location = location;
    }
}

@eventType()
@removeConstraint('OneOpenShift')
class ConstraintsUniqueEventTypeShiftEnded {}

@constraint()
class ConstraintsUniqueEventTypeOneOpenShift implements IConstraint {
    define(builder: IConstraintBuilder): void {
        // Ending the shift releases the named constraint for this employee's event source.
        builder.uniqueFor(ConstraintsUniqueEventTypeShiftStarted, undefined, 'OneOpenShift');
    }
}
```
