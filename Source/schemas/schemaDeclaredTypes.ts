// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { JsonSchema } from './JsonSchema.js';

/** The class used to generate each closed schema node, kept off the schema itself. */
export const schemaDeclaredTypes = new WeakMap<JsonSchema, Function>();
