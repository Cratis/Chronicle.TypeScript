```typescript
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
export class StableIdentityAccountOpened {
    @field(String) readonly name: string;

    constructor(name: string) {
        this.name = name;
    }
}

export class StableIdentityRenamedAccountInfo {
    name = '';
}

// Before a rename, this read model was Accounts.AccountInfo.
// Keep its previous projection id while renaming the class.
@projection('Accounts.AccountInfo', StableIdentityRenamedAccountInfo)
export class StableIdentityRenamedAccountInfoProjection implements IProjectionFor<StableIdentityRenamedAccountInfo> {
    define(builder: IProjectionBuilderFor<StableIdentityRenamedAccountInfo>): void {
        builder.from(StableIdentityAccountOpened);
    }
}
```
