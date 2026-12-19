```typescript
import { EventContext, eventType, handles, IEventStore, reactor, ReactorServices } from '@cratis/chronicle';
import { ReactorScenario } from '@cratis/chronicle/testing';
import { Constructor } from '@cratis/fundamentals';

@eventType()
class ScenarioReadModelVibeCancelled {}

class ScenarioReadModelVibeAttendees {
    constructor(readonly host: string) {}
}

@reactor()
class ScenarioReadModelCancellationReactor {
    constructor(private readonly notify: (host: string) => void) {}

    @handles(ScenarioReadModelVibeCancelled)
    async vibeCancelled(_event: ScenarioReadModelVibeCancelled, context: EventContext, services: ReactorServices): Promise<void> {
        const attendees = await services.readModels.findInstanceById(ScenarioReadModelVibeAttendees, context.eventSourceId);
        if (attendees) this.notify(attendees.host);
    }
}

async function runReactorScenarioWithReadModel(): Promise<void> {
    const vibeId = 'vibe-42';
    const attendees = new ScenarioReadModelVibeAttendees('Ada');
    const notified: string[] = [];
    // Use an explicit event-store double to supply read-model lookups during delivery.
    const servicesEventStore = {
        readModels: {
            async findInstanceById<T>(readModelType: Constructor<T>, key: string): Promise<T | null> {
                return key === vibeId && attendees instanceof readModelType ? attendees : null;
            }
        }
    } as IEventStore;
    const scenario = new ReactorScenario(ScenarioReadModelCancellationReactor, {
        artifacts: { eventTypes: [ScenarioReadModelVibeCancelled] },
        constraints: 'disabled',
        servicesEventStore,
        artifactActivator: type => ({ instance: new type((host: string) => { notified.push(host); }) })
    });

    await scenario.when.forEventSource(vibeId).events(new ScenarioReadModelVibeCancelled());

    if (notified.length !== 1 || notified[0] !== 'Ada') throw new Error('Expected one notification to the host');
}
```
