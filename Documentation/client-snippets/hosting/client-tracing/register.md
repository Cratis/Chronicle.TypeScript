```typescript
import { trace } from '@opentelemetry/api';
import { BasicTracerProvider, SimpleSpanProcessor, SpanExporter } from '@opentelemetry/sdk-trace-base';

function registerChronicleClientTracing(exporter: SpanExporter): BasicTracerProvider {
    const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
    // The TypeScript client emits spans through the global provider; no Chronicle registration call is needed.
    trace.setGlobalTracerProvider(provider);
    return provider;
}
```

See [Observability](../../../observability.md) for Chronicle client telemetry configuration.
