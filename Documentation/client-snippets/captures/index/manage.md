```typescript
import { IEventStore } from '@cratis/chronicle';

class CapturesIndexManage {
    constructor(private readonly store: IEventStore) {}

    async manageInvoiceCapture(id: string, declaration: string): Promise<void> {
        const captures = this.store.captures!;

        // Check the declaration without saving anything
        const problems = await captures.validate(declaration);
        if (problems.length > 0) {
            return;
        }

        // Save it and start it. Repeating this leaves a running capture with the same declaration alone.
        const result = await captures.register(id, declaration);
        if (!result.isSuccess) {
            result.messages.forEach(message => console.log(`${message.line}:${message.column} ${message.message}`));
        }

        // Inspect what it appended, most recent first
        for (const event of await captures.capturedEvents('InvoiceCapture', 20)) {
            console.log(event.sequenceNumber, event.eventTypeId);
        }

        // List, stop and delete
        for (const held of await captures.getAll()) {
            console.log(held.name, held.status);
        }
        await captures.stop(id);
        await captures.delete(id);
    }
}
```
