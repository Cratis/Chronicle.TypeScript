```typescript
import { ChronicleOptions } from '@cratis/chronicle';

function createTlsCertificateAuthority(): ChronicleOptions {
    return ChronicleOptions.fromConnectionString(
        'chronicle://my-server:35000?skipTlsValidation=false&caCertificatePath=/certs/ca.pem');
}
```
