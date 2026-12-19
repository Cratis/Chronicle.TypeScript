```typescript
import { eventType, removeConstraint, unique, UniqueConstraintMode } from '@cratis/chronicle';

@eventType('constraints-model-bound-schedule-version-registered')
class CmbScheduleVersionRegistered {
    @unique({ name: 'ScheduleVersionId', mode: UniqueConstraintMode.PerValue }) versionId = '';
}

@eventType('constraints-model-bound-schedule-version-removed')
@removeConstraint('ScheduleVersionId', 'versionId')
class CmbScheduleVersionRemoved {
    versionId = '';
}

@eventType('constraints-model-bound-schedule-versions-removed')
@removeConstraint('ScheduleVersionId')
class CmbScheduleVersionsRemoved {
}
```
