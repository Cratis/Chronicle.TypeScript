// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Special categories of personal data under GDPR Article 9. A value declares at most one category. */
export enum SpecialCategory {
    /** No special category declared. */
    None = 0,
    RacialOrEthnicOrigin = 1,
    PoliticalOpinions = 2,
    ReligiousOrPhilosophicalBeliefs = 3,
    TradeUnionMembership = 4,
    Genetic = 5,
    /** Biometric data used to uniquely identify a person. */
    Biometric = 6,
    Health = 7,
    SexLifeOrSexualOrientation = 8
}
