// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { RegistrationArtifactKind as Artifact } from './RegistrationArtifactKind.js';
import { RegistrationMode } from './RegistrationMode.js';

const inline = [Artifact.EventType, Artifact.Trigger, Artifact.EventSource, Artifact.ReadModel, Artifact.Constraint, Artifact.Projection,
    Artifact.Graph, Artifact.Webhook, Artifact.ExternalSubscription, Artifact.Capture, Artifact.SeedData];
const hosted = [Artifact.Reactor, Artifact.Reducer, Artifact.ReadModelReactor];

/** Determines which kinds belong to an automatic registration pass. */
export function startupArtifacts(mode: RegistrationMode, hostsObservers: boolean): readonly Artifact[] {
    switch (mode) {
        case RegistrationMode.AtDeployment: return [];
        case RegistrationMode.EventTypesOnly: return [Artifact.EventType];
        case RegistrationMode.Inline: return hostsObservers ? [...inline, ...hosted] : inline;
    }
}
