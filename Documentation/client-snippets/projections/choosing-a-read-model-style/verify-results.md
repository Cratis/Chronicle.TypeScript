```typescript
import { ReadModelScenario } from '@cratis/chronicle/testing';
import { Constructor } from '@cratis/fundamentals';

// Uses the events and the three supported implementations above. Call from a test.
async function verifyChoosingStyleResults(): Promise<void> {
    const artifacts = {
        eventTypes: [ChoosingStyleBookRegistered, ChoosingStyleBookBorrowed, ChoosingStyleBookReturned],
        projections: [ChoosingStyleBookStatusProjection],
        reducers: [ChoosingStyleBookStatusReducer]
    };
    const registered = Object.assign(new ChoosingStyleBookRegistered(), { title: 'Dune', isbn: '9780441172719' });
    const borrowed = Object.assign(new ChoosingStyleBookBorrowed(), { memberName: 'Avery' });
    const returned = new ChoosingStyleBookReturned();
    const id = 'book-42';
    const available = { id, title: registered.title, isbn: registered.isbn, isBorrowed: false, borrowedBy: null };
    const onLoan = { isBorrowed: true, borrowedBy: borrowed.memberName };
    const unknownBook = { ...available, title: null, isbn: null };

    type Status = {
        id: string;
        title: string | null;
        isbn: string | null;
        isBorrowed: boolean;
        borrowedBy: string | null;
    };
    const cases: [object[], Status | null][] = [
        [[], null],
        [[registered], available],
        [[registered, borrowed], { ...available, ...onLoan }],
        [[registered, borrowed, returned], available],
        [[registered, borrowed, registered], available],
        [[borrowed], { ...unknownBook, ...onLoan }],
        [[returned], unknownBook]
    ];
    const models: Constructor<Status>[] = [
        ChoosingStyleBookStatusModelBound, ChoosingStyleBookStatusFluent, ChoosingStyleBookStatusReducerModel
    ];

    for (const model of models) {
        for (const [events, expected] of cases) {
            const scenario = new ReadModelScenario(model, artifacts);
            scenario.given.forEventSource(id).events(...events);
            const actual = await scenario.instanceForEventSourceId(id);
            if (expected === null ? actual !== null : !actual ||
                actual.id !== expected.id || actual.title !== expected.title || actual.isbn !== expected.isbn ||
                actual.isBorrowed !== expected.isBorrowed || actual.borrowedBy !== expected.borrowedBy) {
                throw new Error(`Unexpected book status from ${model.name} after ${events.map(event => event.constructor.name).join(', ')}`);
            }
        }
    }
}
```
