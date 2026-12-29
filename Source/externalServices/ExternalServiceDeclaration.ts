// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IExternalServiceBuilder } from './IExternalServiceBuilder.js';

/** An external service the client registers with the kernel before it registers its artifacts. */
export interface ExternalServiceDeclaration {
    /** The name of the external service, which `@externalServiceSink` refers to. */
    readonly name: string;

    /** Configures the service. */
    readonly configure: (builder: IExternalServiceBuilder) => void;
}
