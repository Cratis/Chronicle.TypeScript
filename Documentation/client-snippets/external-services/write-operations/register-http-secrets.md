```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterHttpSecrets {
    constructor(private readonly store: IEventStore) {}

    async registerOrdersApi(apiKey: string, clientSecret: string, customerId: string, customerToken: string): Promise<void> {
        // Store the secrets first: registering a service that names a secret that is not stored is refused.
        await this.store.secrets!.set('orders-api-key', apiKey);
        await this.store.secrets!.set('orders-client-secret', clientSecret);
        await this.store.secrets!.set(`customer-${customerId}-token`, customerToken);

        await this.store.externalServices.register('OrdersApi', builder => builder
            .http('https://orders.example.com')
            .allowWrites()
            .httpPutUpsert('PutOrder', '/orders/{key}', operation => operation

                // The header value comes from the stored secret when the request is built.
                .withSecretHeader('X-Api-Key', 'orders-api-key')

                // {key} is the key of the instance, so every order is written with its own customer's token.
                .withSecretHeader('X-Customer-Token', 'customer-{key}-token')

                // A body property takes its value from a secret the same way.
                .withSecretValue('client_secret', 'orders-client-secret'))
            .httpDeleteRemove('DeleteOrder', '/orders/{key}', operation => operation
                .withoutBody()
                .withSecretHeader('X-Api-Key', 'orders-api-key')));
    }
}
```
