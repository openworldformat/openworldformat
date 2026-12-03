// The motion behaviors' numeric outcomes (spec/rfcs/motion-behaviors.md):
// conformance/outcomes/behaviors.json and conformance/outcomes/motion.json
// give poses at stated times, generated from the closed forms by
// conformance/outcomes/generate-motion.mjs, and this package — the RFC's
// baseline beside the JS renderer — must pose every one of them within
// tolerance, compared exactly as conformance/README.md defines `posed`
// and `posed_origin` — all but the known gaps below.

import XCTest
@testable import OpenWorldFormat

final class MotionOutcomesTests: XCTestCase {
    /// The assertions this package does not pass yet, as the JS renderer
    /// carried its `todo`: the decisions of 2026-12-03 it does not follow
    /// yet (spec/rfcs/motion-behaviors.md, "What each implementation
    /// changes") — the tilt tipping the orbit plane, a look-at target
    /// located with every look_at left out, and a camera turning its −Z.
    /// Each is skipped, and fails once it passes, so the list comes off
    /// with the change.
    private static let knownGaps: Set<String> = [
        "conformance/outcomes/behaviors.json: posed orbiter_entity at t = 0.0",
        "conformance/outcomes/behaviors.json: posed orbiter_entity at t = 1.0",
        "conformance/outcomes/behaviors.json: posed orbiter_entity at t = 4.5",
        "conformance/outcomes/behaviors.json: posed watcher at t = 0.0",
        "conformance/outcomes/behaviors.json: posed watcher at t = 1.0",
        "conformance/outcomes/behaviors.json: posed watcher at t = 4.5",
        "conformance/outcomes/motion.json: posed spotter at t = 1.0",
        "conformance/outcomes/motion.json: posed spotter at t = 2.5",
        "conformance/outcomes/motion.json: posed slate_cam at t = 0.0",
        "conformance/outcomes/motion.json: posed slate_cam at t = 1.5",
        "conformance/outcomes/motion.json: posed dolly_cam at t = 0.0",
        "conformance/outcomes/motion.json: posed dolly_cam at t = 1.0",
        "conformance/outcomes/motion.json: posed dolly_cam at t = 3.0",
        "conformance/outcomes/motion.json: posed dolly_cam at t = 5.0",
    ]
    private static let gapRule = "the tilt, the look-at target rule and the camera's -Z"

    private static func gaps(in file: String) -> Int {
        knownGaps.filter { $0.hasPrefix(file + ":") }.count
    }

    private struct Tolerance {
        var length: Double
        var angleDegrees: Double

        /// The file's, else conformance/README.md's defaults; an assertion's own wins.
        init(_ json: JSONValue?, over base: Tolerance? = nil) {
            length = json?["length"]?.double ?? base?.length ?? 1e-4
            angleDegrees = json?["angle_degrees"]?.double ?? base?.angleDegrees ?? 1e-3
        }
    }

    private struct Outcomes {
        let name: String
        let motion: WorldMotion
        let ids: [String: Int]
        let tolerance: Tolerance
        let expect: [JSONValue]
    }

    private func load(_ file: String) throws -> Outcomes {
        let document = try JSONValue(parsing: try read(root.appendingPathComponent(file)))
        let worldPath = try XCTUnwrap(document["world"]?.string)
        let world = try parseManifest(try read(root.appendingPathComponent(worldPath)))
        return Outcomes(
            name: file, motion: WorldMotion(world.entities),
            ids: Dictionary(uniqueKeysWithValues: world.entities.map { ($0.name, $0.id) }),
            tolerance: Tolerance(document["tolerance"]),
            expect: try XCTUnwrap(document["expect"]?.array))
    }

    private func vector(_ json: JSONValue?) -> SIMD3<Double>? {
        guard let a = json?.array, a.count == 3 else { return nil }
        let c = a.compactMap(\.double)
        return c.count == 3 ? SIMD3(c[0], c[1], c[2]) : nil
    }

    /// Component-wise: the largest difference on any axis.
    private func largest(_ a: SIMD3<Double>, _ b: SIMD3<Double>) -> Double {
        let d = a - b
        return max(abs(d.x), abs(d.y), abs(d.z))
    }

    /// The angle of the turn from `b` to `a`, in degrees — 2·atan2(|v|, |w|)
    /// of b⁻¹·a, which stays exact near no turn.
    private func degreesBetween(_ a: Quaternion, _ b: Quaternion) -> Double {
        let r = b.inverse * a
        return 2 * atan2((r.x * r.x + r.y * r.y + r.z * r.z).squareRoot(), abs(r.w)) * 180 / .pi
    }

    /// One assertion: its kind, entity id, time and body.
    private func parts(_ assertion: JSONValue, in outcomes: Outcomes) throws -> (String, Int, Double, JSONValue) {
        let (kind, body) = try XCTUnwrap(assertion.object?.first)
        let name = try XCTUnwrap(body["entity"]?.string)
        let id = try XCTUnwrap(outcomes.ids[name], "\(outcomes.name): no entity \(name)")
        return (kind, id, try XCTUnwrap(body["time_s"]?.double), body)
    }

    /// Whether one assertion holds; records each miss through `fail`.
    private func holds(_ kind: String, _ id: Int, _ t: Double, _ body: JSONValue, in outcomes: Outcomes,
                       at: String, fail: (String) -> Void) throws {
        let tolerance = Tolerance(body["tolerance"], over: outcomes.tolerance)
        switch kind {
        case "posed":
            let pose = try XCTUnwrap(outcomes.motion.pose(id, at: t))
            let position = try XCTUnwrap(vector(body["position"]))
            if largest(pose.position, position) > tolerance.length {
                fail("\(at): position \(pose.position), expected \(position)")
            }
            let degrees = try XCTUnwrap(vector(body["rotation_degrees"]))
            let turn = degreesBetween(pose.rotation, Quaternion(eulerDegrees: degrees))
            if turn > tolerance.angleDegrees { fail("\(at): rotation off by \(turn)°") }
            let scale = try XCTUnwrap(vector(body["scale"]))
            if largest(pose.scale, scale) > tolerance.length {
                fail("\(at): scale \(pose.scale), expected \(scale)")
            }
        case "posed_origin":
            let origin = try XCTUnwrap(outcomes.motion.worldOrigin(id, at: t))
            let position = try XCTUnwrap(vector(body["position"]))
            if largest(origin, position) > tolerance.length {
                fail("\(at): origin \(origin), expected \(position)")
            }
        default:
            fail("\(at): an assertion kind this test does not know")
        }
    }

    /// Runs every assertion; returns how many it checked and how many it
    /// skipped as known gaps.
    private func run(_ file: String) throws -> (checked: Int, skipped: Int) {
        let outcomes = try load(file)
        var checked = 0, skipped = 0
        for assertion in outcomes.expect {
            let (kind, id, t, body) = try parts(assertion, in: outcomes)
            let at = "\(file): \(kind) \(body["entity"]?.string ?? "") at t = \(t)"
            if Self.knownGaps.contains(at) {
                var missed = false
                try holds(kind, id, t, body, in: outcomes, at: at) { _ in missed = true }
                if !missed { XCTFail("\(at) passes now: take it off knownGaps") }
                skipped += 1
            } else {
                try holds(kind, id, t, body, in: outcomes, at: at) { XCTFail($0) }
                checked += 1
            }
        }
        return (checked, skipped)
    }

    func testTheBehaviorsWorldsMotionOutcomesHold() throws {
        let file = "conformance/outcomes/behaviors.json"
        let counts = try run(file)
        XCTAssertEqual(counts.checked + counts.skipped, 36)
        XCTAssertEqual(counts.skipped, Self.gaps(in: file))
    }

    func testTheMotionWorldsOutcomesHold() throws {
        let file = "conformance/outcomes/motion.json"
        let counts = try run(file)
        XCTAssertEqual(counts.checked + counts.skipped, 67)
        XCTAssertEqual(counts.skipped, Self.gaps(in: file))
    }

    func testTheKnownGaps() throws {
        throw XCTSkip("\(Self.knownGaps.count) assertions skipped until this package follows "
                      + "\(Self.gapRule): \(Self.knownGaps.sorted().joined(separator: "; "))")
    }

    func testPosesArePureInTimeWhateverWasAskedBefore() throws {
        // Every assertion's pose twice on one WorldMotion, the second pass in
        // reverse time order: a pose depends on t alone.
        for file in ["conformance/outcomes/behaviors.json", "conformance/outcomes/motion.json"] {
            let outcomes = try load(file)
            let asked = try outcomes.expect.map { try parts($0, in: outcomes) }
            let first = asked.map { (_, id, t, _) in
                (outcomes.motion.pose(id, at: t), outcomes.motion.worldOrigin(id, at: t))
            }
            let order = asked.indices.sorted { asked[$0].2 > asked[$1].2 }
            for i in order {
                let (_, id, t, _) = asked[i]
                XCTAssertEqual(outcomes.motion.pose(id, at: t), first[i].0, "\(file): entity \(id) at t = \(t)")
                XCTAssertEqual(outcomes.motion.worldOrigin(id, at: t), first[i].1, "\(file): entity \(id) at t = \(t)")
            }
        }
    }
}
