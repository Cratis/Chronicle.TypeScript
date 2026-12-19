```typescript
import { constraint, eventType, IConstraint, IConstraintBuilder, UniqueConstraintMode } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class MappingVersionRegistered {
    @field(String) readonly versionId: string;

    constructor(versionId: string) {
        this.versionId = versionId;
    }
}

@eventType()
class MappingVersionRemoved {
    @field(String) readonly versionId: string;

    constructor(versionId: string) {
        this.versionId = versionId;
    }
}

@eventType()
class MappingVersionsRemoved {
}

@constraint()
class UniqueMappingVersionId implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.unique(unique => unique
            .withMode(UniqueConstraintMode.PerValue)
            .on(MappingVersionRegistered, e => e.versionId)
            .removedWith(MappingVersionRemoved, e => e.versionId)
            .removedWith(MappingVersionsRemoved));
    }
}
```
