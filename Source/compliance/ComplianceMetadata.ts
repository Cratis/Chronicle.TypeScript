// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ComplianceMetadataType } from './ComplianceMetadataType.js';
import type { SpecialCategory } from './SpecialCategory.js';

/**
 * Represents metadata related to compliance.
 */
export interface ComplianceMetadata {
    /**
     * The type of compliance metadata.
     */
    readonly metadataType: ComplianceMetadataType;

    /**
     * Any additional details - can be empty.
     */
    readonly details: string;

    /** Client-side GDPR Article 9 classification. Not included in the schema sent to the kernel. */
    readonly specialCategory?: SpecialCategory;

    /** Client-side classification for data about criminal convictions or offences. Not sent to the kernel. */
    readonly criminal?: boolean;
}
