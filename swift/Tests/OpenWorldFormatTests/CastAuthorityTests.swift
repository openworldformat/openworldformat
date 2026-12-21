// The ext-cast implementing authority (spec/extensions/cast.md, "Intake")
// through this reference's `ingest`: the block read as the extension
// schema pins it, a relationship to the entity itself however its `to`
// names it, any `to` inside a creation's part or an override patch, and
// the warning on a `to` a batch's delete left dangling, given on that
// batch alone. The suite's cases are in conformance/authoring/cases.json,
// run by AuthoringOutcomesTests; these are the edges around them.

import Foundation
import XCTest
@testable import OpenWorldFormat

final class CastAuthorityTests: XCTestCase {
    private func json(_ text: String) -> JSONValue {
        try! JSONValue(parsing: text)
    }

    /// A ground, a crate with an apple on it, a lamp, and a keeper whose
    /// block names the crate and the apple; `extra` adds entities.
    private func yard(_ extra: String = "") throws -> FoldState {
        let more = extra.isEmpty ? "" : ", \(extra)"
        let text = """
        {"version": 3, "meta": {"name": "cast-edges"}, "next_entity_id": 10, "entities": [
          {"id": 1, "name": "ground", "shape": {"Plane": {"x": 20, "z": 20}}},
          {"id": 2, "name": "crate", "shape": {"Cuboid": {"x": 1, "y": 1, "z": 1}}},
          {"id": 3, "name": "apple", "parent": 2, "shape": {"Sphere": {"radius": 0.1}}},
          {"id": 4, "name": "lamp", "shape": {"Cylinder": {"radius": 0.1, "height": 1}}},
          {"id": 5, "name": "keeper", "ext-cast": {"role": "yard keeper", "relationships": [
            {"to": 2, "kind": "looks after"}, {"to": 3, "kind": "guards"}]}}\(more)]}
        """
        return try foldLog(try parseManifest(text), [])
    }

    private func modifyLamp(_ block: String) -> String {
        "[{\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"ext-cast\": \(block)}}}]"
    }

    private func post(_ parts: String) -> String {
        "{\"ModifyWorld\": {\"patch\": {\"creations\": [{\"id\": 1, \"name\": \"post\", \"bbox_half\": [0.1, 0.5, 0.1], \"entities\": [], \"parts\": \(parts)}]}}}"
    }

    private func errors(_ state: FoldState, _ batch: String, file: StaticString = #filePath, line: UInt = #line) -> [String] {
        switch ingest(state, json(batch)) {
        case .refused(let errors): return errors
        case .ingested: XCTFail("committed: \(batch)", file: file, line: line); return []
        }
    }

    private func done(_ state: FoldState, _ batch: String, file: StaticString = #filePath, line: UInt = #line) -> Ingested? {
        switch ingest(state, json(batch)) {
        case .ingested(let done): return done
        case .refused(let errors): XCTFail("refused \(batch): \(errors)", file: file, line: line); return nil
        }
    }

    private func castWarnings(_ done: Ingested?) -> [String] {
        (done?.warnings ?? []).filter { $0.contains("ext-cast relationship") }
    }

    func testTheBlockIsAdmittedAndRefusedAsTheSchemaPinsIt() throws {
        let world = try yard()
        let to = "expected an entity id (an integer of 0 or more) or a name"
        let admitted = [
            "{}", "{\"role\": \"\", \"prominence\": \"lead\", \"traits\": [\"a\", \"a\", \"\"]}",
            "{\"prominence\": \"background\", \"traits\": [], \"relationships\": []}",
            "{\"relationships\": [{\"to\": 0, \"kind\": \"\"}, {\"to\": 2, \"kind\": \"x\", \"note\": \"\"}]}",
            "{\"relationships\": [{\"to\": \"crate\", \"kind\": \"x\"}, {\"to\": 2.0, \"kind\": \"y\"}]}",
            "{\"relationships\": [{\"to\": 2, \"kind\": \"sister\"}, {\"to\": 2, \"kind\": \"rival\"}]}",
            "null",
        ]
        for block in admitted {
            _ = done(world, modifyLamp(block))
        }
        let refused: [(String, String)] = [
            ("5", "/ext-cast: expected an object"),
            ("\"fisherman\"", "/ext-cast: expected an object"),
            ("[]", "/ext-cast: expected an object"),
            ("{\"schedule\": []}", "/ext-cast/schedule: unknown ext-cast field"),
            ("{\"rol\": \"x\"}", "/ext-cast/rol: unknown ext-cast field"),
            ("{\"role\": null}", "/ext-cast/role: expected a string"),
            ("{\"role\": 5}", "/ext-cast/role: expected a string"),
            ("{\"prominence\": \"star\"}", "/ext-cast/prominence: expected lead, supporting or background"),
            ("{\"prominence\": 1}", "/ext-cast/prominence: expected lead, supporting or background"),
            ("{\"traits\": \"a\"}", "/ext-cast/traits: expected a list of strings"),
            ("{\"traits\": [\"a\", 3]}", "/ext-cast/traits/1: expected a string"),
            ("{\"relationships\": {}}", "/ext-cast/relationships: expected a list of relationships"),
            ("{\"relationships\": [\"x\"]}", "/ext-cast/relationships/0: expected an object"),
            ("{\"relationships\": [{\"to\": 2, \"kind\": \"x\", \"notes\": \"\"}]}", "/ext-cast/relationships/0/notes: unknown ext-cast field"),
            ("{\"relationships\": [{\"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: to is required"),
            ("{\"relationships\": [{\"to\": null, \"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: to is required"),
            ("{\"relationships\": [{\"to\": 1.5, \"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: \(to)"),
            ("{\"relationships\": [{\"to\": -1, \"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: \(to)"),
            ("{\"relationships\": [{\"to\": \"\", \"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: \(to)"),
            ("{\"relationships\": [{\"to\": true, \"kind\": \"x\"}]}", "/ext-cast/relationships/0/to: \(to)"),
            ("{\"relationships\": [{\"to\": 2}]}", "/ext-cast/relationships/0/kind: kind is required"),
            ("{\"relationships\": [{\"to\": 2, \"kind\": null}]}", "/ext-cast/relationships/0/kind: kind is required"),
            ("{\"relationships\": [{\"to\": 2, \"kind\": 3}]}", "/ext-cast/relationships/0/kind: expected a string"),
            ("{\"relationships\": [{\"to\": 2, \"kind\": \"x\", \"note\": null}]}", "/ext-cast/relationships/0/note: expected a string"),
        ]
        for (block, error) in refused {
            XCTAssertEqual(errors(world, modifyLamp(block)), ["op 0: \(error)"], block)
        }
    }

    func testTheChecksReachASpawnAPartAndEveryOverridePatch() throws {
        let world = try yard()
        let bad = "{\"rol\": \"x\"}"
        let override = "{\"creation\": 1, \"overrides\": [{\"part\": \"pole\", \"patch\": {\"ext-cast\": \(bad)}}]}"
        let runs: [(String, String)] = [
            ("[{\"SpawnEntity\": {\"entity\": {\"name\": \"k\", \"ext-cast\": \(bad)}}}]", "/ext-cast/rol"),
            ("[\(post("[{\"id\": 1, \"name\": \"pole\", \"ext-cast\": \(bad)}]"))]", "/creations/0/parts/0/ext-cast/rol"),
            ("[{\"SpawnEntity\": {\"entity\": {\"name\": \"k\", \"instance_of\": \(override)}}}]", "/instance_of/overrides/0/patch/ext-cast/rol"),
            ("[{\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"instance_of\": \(override)}}}]", "/instance_of/overrides/0/patch/ext-cast/rol"),
            ("[\(post("[{\"id\": 1, \"name\": \"first\", \"instance_of\": \(override)}]"))]", "/creations/0/parts/0/instance_of/overrides/0/patch/ext-cast/rol"),
        ]
        for (batch, pointer) in runs {
            XCTAssertEqual(errors(world, batch), ["op 0: \(pointer): unknown ext-cast field"], batch)
        }
    }

    func testAnyToInsideAPartOrAnOverridePatchIsRefused() throws {
        let world = try yard()
        let local = "no to inside a creation's part or an override patch"
        func part(_ relationships: String) -> String {
            post("[{\"id\": 1, \"name\": \"pole\", \"ext-cast\": {\"role\": \"pole\", \"prominence\": \"background\", \"traits\": [\"old\"], \"relationships\": \(relationships)}}]")
        }
        _ = done(world, "[\(part("[]"))]")
        for to in ["2", "\"crate\"", "0", "-1"] {
            XCTAssertEqual(errors(world, "[\(part("[{\"to\": \(to), \"kind\": \"x\"}]"))]"),
                           ["op 0: /creations/0/parts/0/ext-cast/relationships/0/to: \(local)"])
        }
        func spawn(_ patch: String) -> String {
            "{\"SpawnEntity\": {\"entity\": {\"name\": \"k\", \"instance_of\": {\"creation\": 1, \"overrides\": [{\"part\": \"pole\", \"patch\": \(patch)}]}}}}"
        }
        _ = done(world, "[\(part("[]")), \(spawn("{\"ext-cast\": {\"role\": \"gate pole\"}}"))]")
        _ = done(world, "[\(part("[]")), \(spawn("{\"ext-cast\": null}"))]")
        XCTAssertEqual(
            errors(world, "[\(part("[]")), \(spawn("{\"ext-cast\": {\"relationships\": [{\"to\": 2, \"kind\": \"x\"}]}}"))]"),
            ["op 1: /instance_of/overrides/0/patch/ext-cast/relationships/0/to: \(local)"])
    }

    func testARelationshipToTheEntityItselfIsRefusedHoweverTheToNamesIt() throws {
        let world = try yard()
        let error = "/ext-cast/relationships/0/to: a relationship to the entity itself"
        func rel(_ to: String) -> String { "{\"relationships\": [{\"to\": \(to), \"kind\": \"x\"}]}" }
        let runs: [(String, Int)] = [
            (modifyLamp(rel("4")), 0),
            (modifyLamp(rel("4.0")), 0),
            (modifyLamp(rel("\"lamp\"")), 0),
            ("[{\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"name\": \"lantern\", \"ext-cast\": \(rel("\"lantern\""))}}}]", 0),
            ("[{\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"name\": \"lantern\"}}}, {\"ModifyEntity\": {\"id\": 4, \"patch\": {\"ext-cast\": \(rel("\"lantern\""))}}}]", 1),
            ("[{\"SpawnEntity\": {\"entity\": {\"name\": \"k\", \"ext-cast\": \(rel("\"k\""))}}}]", 0),
            ("[{\"SpawnEntity\": {\"entity\": {\"id\": 12, \"name\": \"k\", \"ext-cast\": \(rel("12"))}}}]", 0),
            ("[{\"Batch\": {\"ops\": [{\"SpawnEntity\": {\"entity\": {\"name\": \"k\"}}}, {\"ModifyEntity\": {\"id\": \"k\", \"patch\": {\"ext-cast\": \(rel("\"k\""))}}}]}}]", 0),
        ]
        for (batch, op) in runs {
            XCTAssertEqual(errors(world, batch), ["op \(op): \(error)"], batch)
        }
        _ = done(world, "[{\"SpawnEntity\": {\"entity\": {\"name\": \"k\", \"ext-cast\": \(rel("4"))}}}]")
    }

    func testAToADeleteLeftDanglingIsWarnedOfOnThatBatchAndOnlyThere() throws {
        let world = try yard()
        func gone(_ id: Int) -> String {
            "Entity 'keeper' has an ext-cast relationship to entity \(id), which this batch deleted (it names nothing until repointed or dropped)"
        }
        let deleted = done(world, "[{\"DeleteEntity\": {\"id\": \"crate\"}}]")
        XCTAssertEqual(castWarnings(deleted), [gone(2), gone(3)])
        let keeper = deleted?.state.entities.first { $0.id == 5 }
        XCTAssertEqual(keeper?.fields["ext-cast"]?["relationships"]?.array?.first?["to"], .number(2))
        if let after = deleted?.state {
            let later = done(after, "[{\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"transform\": {\"position\": [1, 0, 0]}}}}]")
            XCTAssertEqual(castWarnings(later), [])
        }
        XCTAssertEqual(castWarnings(done(world, "[{\"DeleteEntity\": {\"id\": \"keeper\"}}]")), [])
        XCTAssertEqual(castWarnings(done(world, "[{\"DeleteEntity\": {\"id\": \"keeper\"}}, {\"DeleteEntity\": {\"id\": \"crate\"}}]")), [])
        XCTAssertEqual(castWarnings(done(world, modifyLamp("{\"relationships\": [{\"to\": 99, \"kind\": \"x\"}]}"))), [])
        XCTAssertEqual(castWarnings(done(world, "[{\"Batch\": {\"ops\": [{\"DeleteEntity\": {\"id\": \"apple\"}}]}}]")), [gone(3)])
    }

    func testAHeldBlockTheAuthorityWouldRefuseLoadsAndAnEditWithoutItLeavesIt() throws {
        let held = "{\"rol\": \"keeper\", \"relationships\": [{\"to\": 6, \"kind\": \"is\"}, \"x\"]}"
        let world = try yard("{\"id\": 6, \"name\": \"odd\", \"ext-cast\": \(held)}")
        let moved = done(world, "[{\"ModifyEntity\": {\"id\": \"odd\", \"patch\": {\"transform\": {\"position\": [1, 0, 0]}}}}]")
        XCTAssertEqual(moved?.state.entities.first { $0.id == 6 }?.fields["ext-cast"], json(held))
        _ = done(world, "[{\"ModifyEntity\": {\"id\": \"odd\", \"patch\": {\"ext-cast\": null}}}]")
        _ = done(world, "[{\"DeleteEntity\": {\"id\": \"crate\"}}]")
    }

    func testARefusalInsideABatchRefusesTheWholeBatch() throws {
        let world = try yard()
        XCTAssertEqual(
            errors(world, "[{\"ModifyEntity\": {\"id\": \"crate\", \"patch\": {\"name\": \"hamper\"}}}, {\"Batch\": {\"ops\": [{\"SpawnEntity\": {\"entity\": {\"name\": \"k\"}}}, {\"ModifyEntity\": {\"id\": \"lamp\", \"patch\": {\"ext-cast\": {\"prominence\": \"star\"}}}}]}}]"),
            ["op 1: /ext-cast/prominence: expected lead, supporting or background"])
        XCTAssertEqual(world.entities.first { $0.id == 2 }?.name, "crate")
    }
}
