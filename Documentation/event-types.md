---
title: Event types
description: Find where event types are documented, and learn how to declare TypeScript event classes with decorators so Chronicle can build their schemas.
sharedTopicBridge: true
---

Before you append an event such as `OrderPlaced`, declare its runtime schema and make the class available to your event store. TypeScript's property types do not supply that schema at runtime. The [TypeScript client setup](./getting-started.md) shows how to declare and discover event classes; the shared [event type concept](/chronicle/concepts/event-type/) explains what belongs in an event.

Mark the event class with `@eventType()`. In standard and legacy decorator modes, put `@field(Type)` on each instance field whose runtime schema type Chronicle needs. If you want to construct the event with `new Event(value)`, add a constructor that assigns that field. Do not decorate the constructor parameter: the field supplies the runtime schema type, while the constructor makes creation convenient. Name each constructor parameter after the field it assigns; in standard mode a differently named parameter fails schema generation. Keep constructors safe to call without arguments, because schema inspection and deserialization also construct the class. See [Decorator mode and schema types](./getting-started.md#decorator-mode-and-schema-types) for the supported declarations.

A declaration still has to reach the store's artifact catalog. Follow [Artifact discovery](./getting-started.md#artifact-discovery) for the modules your program actually loads. When you configure `ChronicleOptions` with `clientArtifactsProvider`, the store uses that catalog for discovery, registration, and schema validation instead of the global default provider. Decorating a class does not put it in every store.

If you need to distinguish an event from an arbitrary command response, call `isRegisteredEvent(store, value)` after discovery. It narrows an unknown value to an object only when the value is an instance of a decorated, current-generation event type in that store's discovered catalog. A decorated type absent from `store.eventTypes.all` returns `false`.

Once the type is registered, [append an instance to the event log](./event-log.md) and check the append result. Registration describes what Chronicle can store; it is not evidence that an event was accepted. [Events and event logs](/chronicle/events/) explains where those instances live. When the event's shape needs to change, follow [Event evolution](/chronicle/understanding-event-evolution/) for naming, generations, and schema changes rather than treating a new class definition as a migration.

Native `Map`, `Set`, `WeakMap` and `WeakSet` are not supported in event schemas, read model schemas or reducer state, because JSON serialization turns them into `{}` and loses their entries. Schema generation throws a `TypeError`, and a reducer that returns one fails the partition at that event. Use a plain object declared with `@field(Object)` (an untyped object schema) or an array instead.

When an event property is declared with a class type, Chronicle stores the fields in that class's schema, not fields that exist only on a subclass. The TypeScript client warns once per event type and property path when a subclass instance has fields that won't be stored. To store those fields, declare the property with the subclass itself using `@field(Subclass)`, or `genericArguments: [Subclass]` for a list.

## Add a member without a new generation

Use Chronicle **19.270.0** or later for declared defaults. When you add a non-nullable text, object, or list member to an existing event generation, declare a default or use a new generation. A nullable member can be added without a default; older events that lack the member are returned without it and receive no default. Use `@jsonSchemaProperty({ nullable: true })` to declare nullability; TypeScript's `?` and `| null` are not available to the kernel at runtime. Declaring both `nullable` and `default` is allowed.

```typescript
import { eventType, jsonSchemaProperty } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType('invoice-issued')
class InvoiceIssued {
    @field(String) invoiceId = '';
    @field(String) @jsonSchemaProperty({ nullable: true }) note?: string | null;
    @field(String) @jsonSchemaProperty({ default: 'NOK' }) currency = 'NOK';
}
```

The option supplies the default for older events that lack the added member. The initializer supplies it for new instances in TypeScript. Write the same default in both places; the client cannot check that they match. If a member is already registered without a recorded default, the kernel ignores a default proposed for it. To change a recorded default, use a new generation. The kernel refuses an in-place addition of an `@pii` or `@encrypted` member with a non-null default; use a nullable member or a new generation instead.

Keep the members that are already registered in the same order. The kernel compares the order of required members and refuses the registration when it changes. Adding `nullable` or `default` to a member declared with `@field` keeps its place. If the member already has `@jsonSchemaProperty()` without options, keep that decorator and add a second one with the options; replacing it can move the member.

Chronicle **19.268.0** introduced support for declared defaults, but registering the same fractional default again can fail before **19.270.0**.

Kernels before **19.268.0** do not know `default`. What they do depends on the change:

- A new member that is required and not nullable is refused, with or without a default. The registration fails.
- A new nullable member is accepted, but older events are returned without it. They do not get the default.
- A default added to a member that is already registered is ignored, and the registration succeeds. Chronicle **19.268.0** and later also ignore it when no default was recorded for that member.

Use these options only on event members. Declaring them on a read model class, including inherited members, causes registration to fail. If an event and a read model share a nested class, its options apply to the event but are ignored in the read model.

### Null values are stored as null

With `nullable: true`, an omitted or null number or boolean stays null instead of becoming `0` or `false`. In a composite unique constraint, a null member no longer contributes a value to the claim. An earlier claim with the old `0` or `false` value does not block a new claim for the otherwise identical combination with null. The upgrade does not rewrite events already stored.

Chronicle **19.226.1** and later tolerate the nullability marker on already registered types. Older kernels refuse it as a changed schema. The marker stays when you go back to an earlier version of your application, so null values keep being stored as null. Event registrations without schema options are unaffected.

## Public events and the outbox

Use `@publicEvent` to include an event type in the store's public contract. The client registers it with public visibility, as it does any event type declared for an event store with `@eventStore`, matching the .NET client. Other event types register as private. The kernel refuses manual outbox appends of private event types.

```typescript
import { EventSequenceId, eventType, publicEvent, publishTo } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@publicEvent
@publishTo(EventSequenceId.outbox)
class OrderShipped {
    @field(String) orderId = '';
}
```

`@publishTo` selects where a [projection or reducer targeting this event type](./read-models.md#publish-events-instead-of-storing-read-models) writes its output. It doesn't change where a manual append goes. The outbox accepts only public event types, and the event log is not a valid publication target. To publish to another sequence, pass its ID, for example `@publishTo('shipping-audit')`.

The kernel refuses to append a public event type to the event log. Before you add `@publicEvent` or `@eventStore` to an event type, make sure your application no longer appends it to the event log: once the type registers as public, those appends fail at runtime.

Unlike .NET, which implicitly sends event-type targets to the outbox, the TypeScript client requires `@publishTo`. Omit it to keep the existing read-model sink. Changing that default is reserved for a major release.

## Original and delivered generations

`EventContext.eventType.generation` describes the delivered content, not necessarily its original schema. `EventContext.appendedGeneration` is an optional `EventTypeGeneration`; read its number through `.value`. An unknown original generation is `undefined` (the kernel's zero sentinel is not a real generation), including for events written before it was recorded. Do not substitute the delivered generation for an unknown original.

With Chronicle kernel **19.41.0 or later**, [reactors](./reactors.md#choosing-the-delivered-generation) and [reducers](./reducers.md#choosing-the-delivered-generation) can choose `EventGenerationDelivery.Pinned`. An event appended as generation 2 and delivered to a generation-1 subscription then has delivered generation 1 and appended generation 2. Compatibility delivery remains the default; pinning needs the migration chain and does not change graph or webhook delivery.

To declare an event as a compensation for another event type, add `@compensationFor(OriginalEvent)` next to `@eventType()`, for example `@eventType() @compensationFor(EntryPosted) class EntryReversed { ... }`. Chronicle registers the link with the event type's schema, and a compensation event type can compensate for one event type. Append it with [`eventLog.compensate`](./event-log.md). Observers receive the compensated sequence number as `context.compensationFor`, which is `undefined` for events that are not compensations. See [Event compensation](/chronicle/events/compensation/).
