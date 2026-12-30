// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type {
    BranchesClient,
    CapturesClient,
    SecretsClient,
    ConstraintsClient,
    EventSeedingClient,
    EventSequencesClient,
    EventSourcesClient,
    EventStoresClient,
    EventStoreSubscriptionContributionsClient,
    EventTypesClient,
    ExternalServicesClient,
    FailedPartitionsClient,
    FederationClient,
    IdentitiesClient,
    ImportsClient,
    JobsClient,
    MaterializedReadModelsClient,
    NamespacesClient,
    OccurrencesClient,
    ObserversClient,
    PatternsClient,
    ProjectionsClient,
    ReactorsClient,
    ReadModelExplorerClient,
    ReadModelsClient,
    RecommendationsClient,
    ReducersClient,
    ServerClient,
    WebhooksClient
} from '@cratis/chronicle.contracts';
import type { ComplianceClient } from '../compliance/ComplianceContracts.js';
import type { EventStoreSubscriptionsClient } from '../eventStoreSubscriptions/contracts.js';

/**
 * Represents all Chronicle gRPC services.
 */
export interface ChronicleServices {
    branches: BranchesClient;
    eventStores: EventStoresClient;
    namespaces: NamespacesClient;
    recommendations: RecommendationsClient;
    identities: IdentitiesClient;
    eventSequences: EventSequencesClient;
    /** @internal Appends that must not be resent after a rejected response. */
    receiptedEventSequences?: Partial<Pick<EventSequencesClient, 'appendManyForEventSources' | 'appendManyForEventSourcesWithNamedTags'>>;
    eventTypes: EventTypesClient;
    eventSources: EventSourcesClient;
    constraints: ConstraintsClient;
    observers: ObserversClient;
    eventStoreSubscriptions: EventStoreSubscriptionsClient;
    /** Missing when the implementation does not support it; subscriptions are then registered directly. */
    eventStoreSubscriptionContributions?: EventStoreSubscriptionContributionsClient;
    failedPartitions: FailedPartitionsClient;
    reactors: ReactorsClient;
    reducers: ReducersClient;
    projections: ProjectionsClient;
    readModels: ReadModelsClient;
    readModelExplorer: ReadModelExplorerClient;
    materializedReadModels: MaterializedReadModelsClient;
    jobs: JobsClient;
    patterns: PatternsClient;
    webhooks: WebhooksClient;
    occurrences: OccurrencesClient;
    eventSeeding: EventSeedingClient;
    server: ServerClient;
    compliance: ComplianceClient;
    externalServices: ExternalServicesClient;
    captures: CapturesClient;
    secrets: SecretsClient;
    imports: ImportsClient;
    federation: FederationClient;
}