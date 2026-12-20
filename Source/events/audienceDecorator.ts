// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { decorateClassOrProperty, hasPropertyMetadata, type ChronicleClassOrPropertyDecorator } from '../types/propertyDecoratorMetadata.js';
import { TypeIntrospector } from '../types/TypeIntrospector.js';

const audienceMetadata = 'chronicle:events:audience';

/** Requires an audience on an event class, or takes an audience value from an annotated field. */
export function audience(): ChronicleClassOrPropertyDecorator {
    return decorateClassOrProperty((target, property) => {
        if (property === undefined) {
            Reflect.defineMetadata(audienceMetadata, true, target);
        } else {
            const key = property.toString();
            TypeIntrospector.trackProperty(target.constructor, key);
            Reflect.defineMetadata(audienceMetadata, true, target, key);
        }
    });
}

export function requiresAudience(type: Function): boolean {
    return Reflect.hasMetadata(audienceMetadata, type);
}

export function getAudiencePropertyNames(type: Function): string[] {
    return TypeIntrospector.getTrackedProperties(type).filter(name => hasPropertyMetadata(audienceMetadata, type.prototype, name));
}
