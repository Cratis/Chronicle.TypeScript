// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { trigger } from './trigger.js';

/** The built-in trigger recorded when the activation ends. */
@trigger('shutdown')
export class Shutdown {}
