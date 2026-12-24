// The authoring outcome suite (conformance/authoring/cases.json) through
// this reference's `ingest`: each batch over the base world, and what must
// come back — mirrors rust/tests/authoring_outcomes.rs, the normative
// runner. `ops[].path` is a JSON pointer into the committed op,
// `world[].path` one into the named entity, `manifest[].path` one into the
// world as its manifest; `undo_last` checks the world after the inverse of
// the batch's last op; `warnings` is the receipt's warnings, exactly;
// numbers compare by value.

import Foundation
import XCTest
@testable import OpenWorldFormat

/// A JSON pointer into a value (`/a/0/b`), or nil where it leads nowhere.
/// An array segment is a non-negative integer with no sign and no leading
/// zero; a JSON null at the path is `.null`, a value.
private func at(_ value: JSONValue, _ pointer: String) -> JSONValue? {
    var node = value
    for raw in pointer.split(separator: "/", omittingEmptySubsequences: false).dropFirst() {
        let key = raw.replacingOccurrences(of: "~1", with: "/").replacingOccurrences(of: "~0", with: "~")
        switch node {
        case .array(let items):
            let digits = key.allSatisfy { $0 >= "0" && $0 <= "9" }
            guard !key.isEmpty, digits, key == "0" || !key.hasPrefix("0"),
                  let i = Int(key), items.indices.contains(i) else { return nil }
            node = items[i]
        case .object(let object):
            guard let child = object[key] else { return nil }
            node = child
        default:
            return nil
        }
    }
    return node
}

/// Numbers compare by value — the suite writes 2, a float field reads back 2.0.
private func same(_ a: JSONValue, _ b: JSONValue) -> Bool {
    switch (a, b) {
    case (.number(let x), .number(let y)):
        return abs(x - y) <= 1e-6 * max(abs(x), abs(y), 1)
    case (.array(let x), .array(let y)):
        return x.count == y.count && zip(x, y).allSatisfy { same($0, $1) }
    case (.object(let x), .object(let y)):
        return x.count == y.count && x.allSatisfy { key, value in y[key].map { same(value, $0) } ?? false }
    default:
        return a == b
    }
}

/// The `expect` members this runner implements: a case with any other fails.
private let known: Set<String> = [
    "result", "errors_contain", "warnings", "warnings_contain", "spawned", "ops", "world", "manifest", "undo_last",
]

final class AuthoringOutcomesTests: XCTestCase {
    /// The `expect` members this runner implements, and their shapes: a case
    /// with any other member, a member of the wrong shape, or a member its
    /// result never reads fails rather than passing unread. False when the
    /// case failed here, so the runner reads it no further.
    private func implemented(_ name: String, _ expect: JSONValue) -> Bool {
        var ok = true
        func shape(_ holds: Bool, _ what: String) {
            if !holds {
                XCTFail("\(name): \(what)")
                ok = false
            }
        }
        guard let members = expect.object else {
            XCTFail("\(name): expect is not an object")
            return false
        }
        for key in members.keys {
            shape(known.contains(key), "expect.\(key) is not a member this runner implements")
        }
        let result = expect["result"]?.string ?? ""
        shape(result == "committed" || result == "refused", "expect.result is neither committed nor refused")
        let unread = result == "committed" ? ["errors_contain"] : ["ops", "spawned", "warnings", "warnings_contain", "undo_last"]
        for key in unread {
            shape(members[key] == nil, "expect.\(key) is never read on a \(result) case")
        }
        func pointer(_ p: JSONValue?) -> Bool {
            guard let p = p?.string else { return false }
            return p.isEmpty || p.hasPrefix("/")
        }
        func world(_ p: JSONValue) -> Bool {
            guard let o = p.object, o["entity"]?.string != nil else { return false }
            if o["absent"] == .bool(true) { return o["path"] == nil && o["equals"] == nil }
            return o["absent"] == nil && pointer(o["path"]) && o["equals"] != nil
        }
        func manifest(_ p: JSONValue) -> Bool {
            guard let o = p.object else { return false }
            return pointer(o["path"]) && o["equals"] != nil
        }
        func op(_ p: JSONValue) -> Bool {
            guard let i = p["op"]?.int, i >= 0 else { return false }
            return manifest(p)
        }
        func arrayOf(_ owner: [String: JSONValue], _ key: String, _ whereAt: String, _ predicate: (JSONValue) -> Bool) {
            guard let value = owner[key] else { return }
            guard let list = value.array else {
                shape(false, "\(whereAt) is not an array")
                return
            }
            for (i, p) in list.enumerated() {
                shape(predicate(p), "\(whereAt)[\(i)] is not of its shape")
            }
        }
        arrayOf(members, "errors_contain", "expect.errors_contain") { $0.string != nil }
        arrayOf(members, "warnings", "expect.warnings") { $0.string != nil }
        arrayOf(members, "warnings_contain", "expect.warnings_contain") { $0.string != nil }
        arrayOf(members, "world", "expect.world", world)
        arrayOf(members, "manifest", "expect.manifest", manifest)
        arrayOf(members, "ops", "expect.ops", op)
        if let spawned = members["spawned"] {
            let ids = spawned.object?.values.allSatisfy { ($0.int ?? -1) >= 0 } ?? false
            shape(ids, "expect.spawned is not an object of ids")
        }
        if let undo = members["undo_last"] {
            if let undoMembers = undo.object {
                for key in undoMembers.keys {
                    shape(key == "world" || key == "manifest", "expect.undo_last.\(key) is not a member this runner implements")
                }
                arrayOf(undoMembers, "world", "expect.undo_last.world", world)
                arrayOf(undoMembers, "manifest", "expect.undo_last.manifest", manifest)
            } else {
                shape(false, "expect.undo_last is not an object")
            }
        }
        return ok
    }

    private func checkManifest(_ name: String, _ state: FoldState, _ predicates: [JSONValue], _ place: String) throws {
        let json = try toManifest(state).json
        for p in predicates {
            let path = p["path"]?.string ?? ""
            guard let got = at(json, path) else {
                XCTFail("\(name) (\(place)): the manifest has nothing at \(path)")
                continue
            }
            let want = p["equals"] ?? .null
            XCTAssertTrue(same(got, want), "\(name) (\(place)): the manifest at \(path) is \(got), expected \(want)")
        }
    }

    private func checkWorld(_ name: String, _ state: FoldState, _ predicates: [JSONValue]) {
        for p in predicates {
            let entityName = p["entity"]?.string ?? "?"
            let id = state.nameToId[entityName]
            if p["absent"]?.bool == true {
                XCTAssertNil(id, "\(name): entity '\(entityName)' should be absent")
                continue
            }
            guard let id, let index = state.idToIndex[id] else {
                XCTFail("\(name): no entity '\(entityName)'")
                continue
            }
            let json = state.entities[index].json
            let path = p["path"]?.string ?? ""
            guard let got = at(json, path) else {
                XCTFail("\(name): '\(entityName)' has nothing at \(path): \(json)")
                continue
            }
            let want = p["equals"] ?? .null
            XCTAssertTrue(same(got, want), "\(name): '\(entityName)' at \(path) is \(got), expected \(want)")
        }
    }

    func testAuthoringOutcomesHold() throws {
        let url = root.appendingPathComponent("conformance/authoring/cases.json")
        let suite = try JSONValue(parsing: try String(contentsOf: url, encoding: .utf8))
        // The base as text again, the way a package would hold it.
        let base = try foldLog(try parseManifest(canonicalJson(suite["base"] ?? .null)), [])
        let cases = suite["cases"]?.array ?? []
        XCTAssertFalse(cases.isEmpty)
        for c in cases {
            let name = c["name"]?.string ?? "?"
            let expect = c["expect"] ?? .null
            let world = expect["world"]?.array ?? []
            let manifest = expect["manifest"]?.array ?? []
            guard implemented(name, expect) else { continue }
            switch (ingest(base, c["batch"] ?? .null), expect["result"]?.string) {
            case (.ingested(let done), "committed"?):
                XCTAssertNil(expect["errors_contain"], "\(name): committed, but the suite expects an error")
                if let want = expect["warnings"]?.array {
                    XCTAssertEqual(done.warnings, want.compactMap(\.string), "\(name): warnings")
                }
                for want in expect["warnings_contain"]?.array ?? [] {
                    let want = want.string ?? ""
                    XCTAssertTrue(
                        done.warnings.contains { $0.contains(want) },
                        "\(name): no warning contains \"\(want)\": \(done.warnings)"
                    )
                }
                for (n, id) in expect["spawned"]?.object ?? [:] {
                    XCTAssertEqual(done.spawned[n], id.int, "\(name): spawned \(n) -> \(done.spawned)")
                }
                for p in expect["ops"]?.array ?? [] {
                    let i = p["op"]?.int ?? 0
                    let path = p["path"]?.string ?? ""
                    guard let got = at(done.ops[i], path) else {
                        XCTFail("\(name): op \(i) has nothing at \(path): \(done.ops[i])")
                        continue
                    }
                    let want = p["equals"] ?? .null
                    XCTAssertTrue(same(got, want), "\(name): op \(i) at \(path) is \(got), expected \(want)")
                }
                checkWorld(name, done.state, world)
                try checkManifest(name, done.state, manifest, "ingested")
                let baseManifest = try parseManifest(canonicalJson(suite["base"] ?? .null))
                let folded = try foldLog(baseManifest, [LogEntry(revision: 1, ops: done.ops)])
                try checkManifest(name, folded, manifest, "folded")
                if let undo = expect["undo_last"], let last = done.ops.last {
                    let before = try foldLog(baseManifest, [LogEntry(revision: 1, ops: Array(done.ops.dropLast()))])
                    let inverse = try computeInverse(last, before)
                    let undone = try foldLog(try toManifest(done.state), [LogEntry(revision: 2, ops: [inverse])])
                    checkWorld("\(name) (undo_last)", undone, undo["world"]?.array ?? [])
                    try checkManifest(name, undone, undo["manifest"]?.array ?? [], "undo_last")
                }
            case (.refused(let errors), "refused"?):
                for want in expect["errors_contain"]?.array ?? [] {
                    let want = want.string ?? ""
                    XCTAssertTrue(
                        errors.contains { $0.contains(want) },
                        "\(name): no error contains \"\(want)\": \(errors)"
                    )
                }
                checkWorld(name, base, world)
                try checkManifest(name, base, manifest, "base")
                XCTAssertNil(expect["undo_last"], "\(name): a refused batch has nothing to undo")
            case (.ingested, let other):
                XCTFail("\(name): committed, expected \(other ?? "?")")
            case (.refused(let errors), let other):
                XCTFail("\(name): refused (\(errors)), expected \(other ?? "?")")
            }
        }
    }
}
