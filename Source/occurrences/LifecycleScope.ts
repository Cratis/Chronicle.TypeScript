// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Whether startup and shutdown are delivered in application scope or once per kernel-returned namespace. */
export type LifecycleScope = 'application' | 'allNamespaces';
