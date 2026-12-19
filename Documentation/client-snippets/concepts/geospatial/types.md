```typescript
import { LineString, LinearRing, Point, Polygon } from '@cratis/fundamentals';

// These are Fundamentals types; the Chronicle TypeScript client does not generate geospatial schemas for them.
function createGeospatialPoint(): Point {
    return new Point(10.456, 42.123);
}

function createGeospatialPath(): LineString {
    return new LineString([
        new Point(10.456, 42.123),
        new Point(11.789, 43.456)
    ]);
}

function createGeospatialBoundary(): Polygon {
    return new Polygon(new LinearRing([
        new Point(0, 0),
        new Point(10, 0),
        new Point(10, 10),
        new Point(0, 10),
        new Point(0, 0)
    ]));
}
```
