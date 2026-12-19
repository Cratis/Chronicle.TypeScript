```typescript
import { eventType, eventTypeMigration, IEventMigrationBuilder, IEventTypeMigration } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

const enum MigrationsValueMapSubscriptionStateV1 {
    Unknown = 0,
    Active = 1,
    Cancelled = 2
}

const enum MigrationsValueMapSubscriptionState {
    Unspecified = 100,
    Running = 101,
    Stopped = 102
}

@eventType('subscription-state-changed', 1)
class MigrationsValueMapSubscriptionChangedV1 {
    @field(Number) readonly state: MigrationsValueMapSubscriptionStateV1;

    constructor(state: MigrationsValueMapSubscriptionStateV1) {
        this.state = state;
    }
}

@eventType('subscription-state-changed', 2)
class MigrationsValueMapSubscriptionChanged {
    @field(Number) readonly state: MigrationsValueMapSubscriptionState;

    constructor(state: MigrationsValueMapSubscriptionState) {
        this.state = state;
    }
}

@eventTypeMigration(MigrationsValueMapSubscriptionChanged, MigrationsValueMapSubscriptionChangedV1)
class MigrationsValueMapSubscriptionMigration implements IEventTypeMigration<MigrationsValueMapSubscriptionChanged, MigrationsValueMapSubscriptionChangedV1> {
    // The TypeScript builder takes an explicit map for each direction.
    upcast(builder: IEventMigrationBuilder<MigrationsValueMapSubscriptionChanged, MigrationsValueMapSubscriptionChangedV1>): void {
        builder.properties(properties => properties.mapValues('state', 'state', [
            { from: MigrationsValueMapSubscriptionStateV1.Unknown, to: MigrationsValueMapSubscriptionState.Unspecified },
            { from: MigrationsValueMapSubscriptionStateV1.Active, to: MigrationsValueMapSubscriptionState.Running },
            { from: MigrationsValueMapSubscriptionStateV1.Cancelled, to: MigrationsValueMapSubscriptionState.Stopped }
        ]));
    }

    downcast(builder: IEventMigrationBuilder<MigrationsValueMapSubscriptionChangedV1, MigrationsValueMapSubscriptionChanged>): void {
        builder.properties(properties => properties.mapValues('state', 'state', [
            { from: MigrationsValueMapSubscriptionState.Unspecified, to: MigrationsValueMapSubscriptionStateV1.Unknown },
            { from: MigrationsValueMapSubscriptionState.Running, to: MigrationsValueMapSubscriptionStateV1.Active },
            { from: MigrationsValueMapSubscriptionState.Stopped, to: MigrationsValueMapSubscriptionStateV1.Cancelled }
        ]));
    }
}
```
