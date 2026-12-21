```typescript
const status = await store.readModels.findInstanceById(BookStatus, bookId);

if (status !== null) {
    console.log(`${status.title}: ${status.isBorrowed ? status.borrowedBy : 'on the shelf'}`);
}
```
