// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The direction of transfer as seen by the accepting kernel. */
export enum FederationDirection {
    /** Events leave the acceptor for the peer. */
    AcceptorOutbound = 0,

    /** Events arrive at the acceptor from the peer. */
    AcceptorInbound = 1
}
