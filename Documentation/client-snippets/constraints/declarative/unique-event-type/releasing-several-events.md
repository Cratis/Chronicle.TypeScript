```typescript
import { constraint, eventType, removeConstraint, IConstraint, IConstraintBuilder } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ConstraintsUniqueEventTypeSeveralLoanCheckedOut {
    @field(String) readonly title: string;

    constructor(title: string) {
        this.title = title;
    }
}

// Either event releases the named constraint for the same event source.
@eventType()
@removeConstraint('OneOpenLoan')
class ConstraintsUniqueEventTypeSeveralLoanReturned {}

@eventType()
@removeConstraint('OneOpenLoan')
class ConstraintsUniqueEventTypeSeveralLoanWrittenOff {}

@constraint()
class ConstraintsUniqueEventTypeSeveralOneOpenLoan implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.uniqueFor(ConstraintsUniqueEventTypeSeveralLoanCheckedOut, undefined, 'OneOpenLoan');
    }
}
```
