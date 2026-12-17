// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

extern alias KernelContracts;

using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.Json.Nodes;
using ContractEventType = KernelContracts::Cratis.Chronicle.Contracts.Events.EventType;
using ContractAutoMap = KernelContracts::Cratis.Chronicle.Contracts.Projections.AutoMap;
using ContractFrom = KernelContracts::Cratis.Chronicle.Contracts.Projections.FromDefinition;
using ContractJoin = KernelContracts::Cratis.Chronicle.Contracts.Projections.JoinDefinition;
using ContractRemoval = KernelContracts::Cratis.Chronicle.Contracts.Projections.RemovedWithDefinition;
using ContractDefinition = KernelContracts::Cratis.Chronicle.Contracts.Projections.ProjectionDefinition;
using ContractChildren = KernelContracts::Cratis.Chronicle.Contracts.Projections.ChildrenDefinition;
using ContractAll = KernelContracts::Cratis.Chronicle.Contracts.Projections.FromEveryDefinition;
using ContractEventProperty = KernelContracts::Cratis.Chronicle.Contracts.Projections.FromEventPropertyDefinition;

namespace ProjectionOracle;

/// <summary>
/// Reads TypeScript's array-of-key/value wire dictionaries without inventing projection semantics.
/// </summary>
internal static class FixtureDefinition
{
    static readonly JsonSerializerOptions _strict = new() { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };

    public static ContractDefinition Read(JsonObject node)
    {
        Only(node, "EventSequenceId", "Identifier", "ReadModel", "IsActive", "IsRewindable", "InitialModelState",
            "From", "Join", "Children", "FromEvery", "All", "FromEventProperty", "RemovedWith",
            "RemovedWithJoin", "Tags", "AutoMap", "Nested", "SubscribesToAllEvents", "NoAutoMapProperties", "LastUpdated");
        var children = node["Children"]?.AsObject();
        var hasNestedChildren = children?.Any(entry => entry.Value is JsonObject child &&
            child.ContainsKey("Children") && child["Children"] is not JsonObject { Count: 0 }) == true;
        if (hasNestedChildren) ValidateNestedHierarchy(node, children!);
        var definition = new ContractDefinition
        {
            EventSequenceId = node["EventSequenceId"]!.GetValue<string>(),
            Identifier = node["Identifier"]!.GetValue<string>(),
            ReadModel = node["ReadModel"]!.GetValue<string>(),
            IsActive = node["IsActive"]!.GetValue<bool>(),
            IsRewindable = node["IsRewindable"]!.GetValue<bool>(),
            InitialModelState = node["InitialModelState"]!.GetValue<string>(),
            SubscribesToAllEvents = node["SubscribesToAllEvents"]?.GetValue<bool>() ?? false,
            AutoMap = (KernelContracts::Cratis.Chronicle.Contracts.Projections.AutoMap)node["AutoMap"]!.GetValue<int>(),
            NoAutoMapProperties = node["NoAutoMapProperties"]!.AsArray().Select(item => item!.GetValue<string>()).ToList()
        };
        ReadEntries<ContractFrom>(node["From"]!.AsArray(), definition.From);
        ReadEntries<ContractRemoval>(node["RemovedWith"]!.AsArray(), definition.RemovedWith);
        ReadEntries<ContractJoin>(node["Join"]!.AsArray(), definition.Join);
        RejectRootOperations(node, definition);
        if (children is not null)
        {
            foreach (var (property, child) in children)
            {
                definition.Children.Add(property, ReadChildren(child!.AsObject(), hasNestedChildren));
            }
        }
        if (node["All"] is JsonObject all)
        {
            Only(all, "Properties", "IncludeChildren", "AutoMap");
            definition.All = all.Deserialize<ContractAll>(_strict)!;
        }
        return definition;
    }

    static void ReadEntries<T>(JsonArray entries, IDictionary<ContractEventType, T> target)
    {
        foreach (var entry in entries)
        {
            Only(entry!.AsObject(), "Key", "Value");
            target.Add(entry["Key"]!.Deserialize<ContractEventType>(_strict)!, entry["Value"]!.Deserialize<T>(_strict)!);
        }
    }

    static void RejectRootOperations(JsonObject node, ContractDefinition definition)
    {
        var hasParentKey = definition.From.Values.Any(from => !string.IsNullOrEmpty(from.ParentKey));
        var hasRemovalParentKey = definition.RemovedWith.Values.Any(removal => !string.IsNullOrEmpty(removal.ParentKey));
        if (hasParentKey || hasRemovalParentKey)
        {
            throw new NotSupportedException("Oracle fixtures support root-level projections only.");
        }
        RejectNonemptyBranches(node, "", "FromEvery", "RemovedWithJoin", "Nested");
        var hasUnsupportedMetadata = (node["FromEventProperty"] ?? node["LastUpdated"]) is not null;
        var hasTags = node["Tags"] is JsonArray { Count: > 0 };
        if (hasUnsupportedMetadata || hasTags)
        {
            throw new NotSupportedException("Oracle fixture has unsupported FromEventProperty, LastUpdated or Tags operation.");
        }
    }

    static void RejectNonemptyBranches(JsonObject node, string prefix, params string[] fields)
    {
        foreach (var name in fields)
        {
            if (IsNonemptyBranch(node[name]))
            {
                throw new NotSupportedException($"Oracle fixture contains unsupported {prefix}{name} operation.");
            }
        }
    }

    static bool IsNonemptyBranch(JsonNode? node) => node switch
    {
        JsonArray array => array.Count != 0,
        JsonObject map => map.Count != 0,
        _ => false
    };

    static void ValidateNestedHierarchy(JsonObject root, JsonObject children)
    {
        var (childName, child) = SingleChild(children, "Children");
        var childPath = $"Children.{childName}";
        var (leafName, leaf) = SingleChild(Required(child, "Children").AsObject(), $"{childPath}.Children");
        var leafPath = $"{childPath}.Children.{leafName}";
        if (Required(leaf, "Children").AsObject().Count != 0) throw UnsupportedNested($"{leafPath}.Children");

        RejectNestedOperations(root, "root", ContractAutoMap.Enabled);
        RejectNestedOperations(child, childPath, ContractAutoMap.Inherit);
        RejectNestedOperations(leaf, leafPath, ContractAutoMap.Inherit);
        if (Required(root, "InitialModelState").GetValue<string>() != "{}") throw UnsupportedNested("InitialModelState");
        if (Required(root, "FromEvery").AsArray().Count != 0) throw UnsupportedNested("FromEvery");
        if (Required(root, "Tags").AsArray().Count != 0) throw UnsupportedNested("Tags");
        if (root.ContainsKey("SubscribesToAllEvents") && Required(root, "SubscribesToAllEvents").GetValue<bool>())
            throw UnsupportedNested("SubscribesToAllEvents");

        var childId = DirectProperty(Required(child, "IdentifiedBy").GetValue<string>(), $"{childPath}.IdentifiedBy");
        var leafId = DirectProperty(Required(leaf, "IdentifiedBy").GetValue<string>(), $"{leafPath}.IdentifiedBy");
        if (string.Equals(childName, "id", StringComparison.OrdinalIgnoreCase)) throw UnsupportedNested(childPath);
        if (string.Equals(childId, leafName, StringComparison.OrdinalIgnoreCase)) throw UnsupportedNested($"{childPath}.IdentifiedBy");
        if (string.Equals(childId, leafId, StringComparison.OrdinalIgnoreCase)) throw UnsupportedNested($"{leafPath}.IdentifiedBy");

        var rootEvent = ReadNestedFrom(root, "From", "$eventSourceId", "", childName);
        var childEvent = ReadNestedFrom(child, $"{childPath}.From", childId, "");
        var leafEvent = ReadNestedFrom(leaf, $"{leafPath}.From", leafId, childId);
        if (new[] { rootEvent, childEvent, leafEvent }.Distinct(StringComparer.Ordinal).Count() != 3)
        {
            throw UnsupportedNested($"{leafPath}.From.Key.Id");
        }
    }

    static (string Name, JsonObject Child) SingleChild(JsonObject children, string path)
    {
        if (children.Count != 1) throw UnsupportedNested(path);
        var (name, _) = children.Single();
        return (DirectProperty(name, path), Required(children, name).AsObject());
    }

    static void RejectNestedOperations(JsonObject node, string path, ContractAutoMap autoMap)
    {
        foreach (var field in new[] { "Join", "RemovedWith", "RemovedWithJoin" })
        {
            if (Required(node, field).AsArray().Count != 0) throw UnsupportedNested($"{path}.{field}");
        }
        if (Required(node, "Nested").AsObject().Count != 0) throw UnsupportedNested($"{path}.Nested");
        if (node["FromEventProperty"] is not null) throw UnsupportedNested($"{path}.FromEventProperty");
        if (node.ContainsKey("NoAutoMapProperties") && Required(node, "NoAutoMapProperties").AsArray().Count != 0)
            throw UnsupportedNested($"{path}.NoAutoMapProperties");
        if (Required(node, "AutoMap").GetValue<int>() != (int)autoMap) throw UnsupportedNested($"{path}.AutoMap");

        var all = Required(node, "All").AsObject();
        Only(all, "Properties", "IncludeChildren", "AutoMap");
        if (Required(all, "Properties").AsObject().Count != 0 || Required(all, "IncludeChildren").GetValue<bool>() ||
            Required(all, "AutoMap").GetValue<int>() != (int)ContractAutoMap.Inherit) throw UnsupportedNested($"{path}.All");
    }

    static string ReadNestedFrom(JsonObject node, string path, string key, string parentKey, string? rootCollection = null)
    {
        var from = Required(node, "From").AsArray();
        if (from.Count != 1) throw UnsupportedNested(path);
        var entry = from.Single()?.AsObject() ?? throw UnsupportedNested(path);
        Only(entry, "Key", "Value");
        var eventType = Required(entry, "Key").AsObject();
        Only(eventType, "Id", "Generation", "Tombstone");
        var eventId = Required(eventType, "Id").GetValue<string>();
        if (string.IsNullOrEmpty(eventId) || Required(eventType, "Generation").GetValue<uint>() == 0 ||
            Required(eventType, "Tombstone").GetValue<bool>()) throw UnsupportedNested($"{path}.Key");

        var value = Required(entry, "Value").AsObject();
        Only(value, "Properties", "Key", "ParentKey");
        if (Required(value, "Key").GetValue<string>() != key) throw UnsupportedNested($"{path}.Key");
        if (Required(value, "ParentKey").GetValue<string>() != parentKey) throw UnsupportedNested($"{path}.ParentKey");
        var properties = Required(value, "Properties").AsObject();
        if (rootCollection is null)
        {
            if (properties.Count != 0) throw UnsupportedNested($"{path}.Properties");
        }
        else
        {
            if (properties.Count != 1) throw UnsupportedNested($"{path}.Properties");
            var mapping = properties.Single();
            DirectProperty(mapping.Key, $"{path}.Properties");
            if (mapping.Value?.GetValue<string>() != mapping.Key ||
                string.Equals(mapping.Key, rootCollection, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(mapping.Key, "id", StringComparison.OrdinalIgnoreCase)) throw UnsupportedNested($"{path}.Properties");
        }
        return eventId;
    }

    static string DirectProperty(string name, string path) =>
        name.Length != 0 && char.IsAsciiLetter(name[0]) && name.All(character => char.IsAsciiLetterOrDigit(character) || character == '_')
            ? name
            : throw UnsupportedNested(path);

    static NotSupportedException UnsupportedNested(string path) => new($"Oracle fixture contains unsupported nested child wire at {path}.");

    /// <summary>
    /// Reads a child, including the pinned 19.30.0 FromEventProperty contract. Only a validated hierarchy can contain a leaf.
    /// </summary>
    static ContractChildren ReadChildren(JsonObject node, bool includeLeaf = false)
    {
        Only(node, "IdentifiedBy", "From", "Join", "Children", "All", "FromEventProperty", "RemovedWith",
            "RemovedWithJoin", "AutoMap", "Nested", "NoAutoMapProperties");
        var children = new ContractChildren
        {
            IdentifiedBy = node["IdentifiedBy"]!.GetValue<string>(),
            AutoMap = (KernelContracts::Cratis.Chronicle.Contracts.Projections.AutoMap)node["AutoMap"]!.GetValue<int>(),
            NoAutoMapProperties = node["NoAutoMapProperties"]?.AsArray().Select(item => item!.GetValue<string>()).ToList() ?? []
        };
        ReadEntries<ContractFrom>(node["From"]!.AsArray(), children.From);
        ReadEntries<ContractRemoval>(node["RemovedWith"]!.AsArray(), children.RemovedWith);
        ReadEntries<ContractJoin>(node["Join"]!.AsArray(), children.Join);
        if (includeLeaf)
        {
            var (property, leaf) = Required(node, "Children").AsObject().Single();
            children.Children.Add(property, ReadChildren(leaf!.AsObject()));
        }
        else
        {
            RejectNonemptyBranches(node, "child ", "Children");
        }
        RejectNonemptyBranches(node, "child ", "RemovedWithJoin", "Nested");
        RejectChildAll(node["All"]);
        if (node["FromEventProperty"] is not null)
        {
            children.FromEventProperty = ReadEventProperty(node["FromEventProperty"]!.AsObject());
        }
        return children;
    }

    static void RejectChildAll(JsonNode? node)
    {
        if (node is not JsonObject all) return;
        Only(all, "Properties", "IncludeChildren", "AutoMap");
        var hasProperties = all["Properties"] is JsonObject { Count: > 0 };
        var includesChildren = all["IncludeChildren"]?.GetValue<bool>() == true;
        var overridesAutoMap = all["AutoMap"]?.GetValue<int>() != 0;
        if (new[] { hasProperties, includesChildren, overridesAutoMap }.Any(value => value))
        {
            throw new NotSupportedException("Oracle fixture has unsupported child All or FromEventProperty operation.");
        }
    }

    static ContractEventProperty ReadEventProperty(JsonObject node)
    {
        Only(node, "Event", "PropertyExpression");
        var eventType = Required(node, "Event").AsObject();
        Only(eventType, "Id", "Generation", "Tombstone");
        return new ContractEventProperty
        {
            Event = new ContractEventType
            {
                Id = Required(eventType, "Id").GetValue<string>(),
                Generation = Required(eventType, "Generation").GetValue<uint>(),
                Tombstone = eventType.ContainsKey("Tombstone") && Required(eventType, "Tombstone").GetValue<bool>()
            },
            PropertyExpression = Required(node, "PropertyExpression").GetValue<string>()
        };
    }

    static JsonNode Required(JsonObject node, string property) =>
        node[property] ?? throw new InvalidOperationException($"Missing fixture wire field '{property}'.");

    static void Only(JsonObject node, params string[] fields)
    {
        foreach (var field in node.Select(entry => entry.Key))
        {
            if (!fields.Contains(field, StringComparer.Ordinal))
            {
                throw new InvalidOperationException($"Unknown fixture wire field '{field}'.");
            }
        }
    }
}
