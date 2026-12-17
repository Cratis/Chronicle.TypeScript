// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

extern alias KernelContracts;
extern alias KernelStorage;

using System.Reflection;
using System.Runtime.CompilerServices;
using Cratis.Chronicle.Testing.EventSequences;
using KernelServiceAccessor = KernelContracts::Cratis.Chronicle.Contracts.IChronicleServicesAccessor;
using KernelStore = KernelStorage::Cratis.Chronicle.Storage.IStorage;

namespace ProjectionOracle;

/// <summary>
/// Reaches the packaged in-process kernel behind an <see cref="EventScenario"/>.
/// The scenario keeps its testing event store as the second item of its private <c>_created</c>
/// tuple; that store's internal <c>Connection</c> exposes the kernel services and its internal
/// <c>Storage</c> is the in-memory kernel storage those services use. All of these are internal
/// to the Testing package, so a changed shape fails loudly instead of falling back.
/// </summary>
internal static class ScenarioServices
{
    public static KernelServiceAccessor For(EventScenario scenario) =>
        Internal<KernelServiceAccessor>(scenario, "Connection");

    public static KernelStore Storage(EventScenario scenario) =>
        Internal<KernelStore>(scenario, "Storage");

    static T Internal<T>(EventScenario scenario, string property) where T : class
    {
        var created = typeof(EventScenario).GetField("_created", BindingFlags.Instance | BindingFlags.NonPublic)?.GetValue(scenario) as ITuple
            ?? throw new InvalidOperationException("Chronicle Testing EventScenario no longer exposes its _created tuple. Review the package pin.");
        var root = created.Length > 1 ? created[1] : null;
        var value = root?.GetType().GetProperty(property, BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public)?.GetValue(root);
        return value as T
            ?? throw new InvalidOperationException($"Chronicle Testing EventScenario store no longer exposes {property} as {typeof(T).Name}. Review the package pin.");
    }
}
