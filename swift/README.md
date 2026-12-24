# openworldformat (SwiftPM)

The Open World Format's Apple-surface package. The core — parse a
`.world` manifest, fold its session log — is pure Foundation, no
dependencies, and deliberately **no renderer**: this is the format's
fourth reference implementation, the one an iOS, iPadOS, visionOS or
macOS app imports. Rendering is the app's job ([worldwalk] is the
viewer); physics is the Rust crate's job (its reference solver).

It is also the fold contract's fourth independently-built
implementation, sharing no code with the JS, Python or Rust ones —
every conformance world the other references fold, this package folds
too, with the same entity counts pinned in its tests.

[worldwalk]: https://github.com/openworldformat/worldwalk

## Add

```swift
// Package.swift
dependencies: [
    .package(url: "https://github.com/openworldformat/openworldformat", from: "0.6.0")
],
targets: [
    .target(name: "YourTarget", dependencies: [
        .product(name: "OpenWorldFormat", package: "openworldformat")
    ])
]
```

or Xcode → File → Add Package Dependencies → the same URL, then
`import OpenWorldFormat`. The manifest lives at the repository root
(SwiftPM requires it at the checkout root); the sources and tests are
this directory. Releases are bare semver tags (`v0.3.5` on) — the
`js-v*`/`rust-v*` tags don't parse as versions. The package's 0.x
minor is its own binding-compatibility line, not the spec draft's
number ([versioning policy](../spec/versioning.md)). Consumers need
macOS 14 / iOS 17 / visionOS 1 or later.

## Use

```swift
import OpenWorldFormat

let package = try WorldPackage(directory: worldURL)   // a .world folder
let state = try package.folded()                      // the world at head revision
state.name                                           // "hello-world"
state.entities                                       // base + every applied edit
state.appliedEdits                                   // how many edits the log held

for entity in state.entities {
    let position = entity.transform?.position        // SIMD3<Double>
    let shape = entity.shape                         // .sphere(radius: 0.75), …
    let material = entity.material                   // color, roughness, metallic, …
}

// Branches: the same log, a different tip.
let history = try package.history()                  // tips, children
let variant = try foldPath(package.base, package.entries, tip: "e5")

// Save-game state: typed fields, folded over the declaration.
let stateValues = package.stateValues().values       // ["score.tour": 1]

// Behaviors: every entity posed at folded time, as the spec states it.
let motion = WorldMotion(state.entities)             // decode once per fold
for (id, pose) in motion.poses(at: 2.5) {            // seconds from load
    pose.position                                    // relative to the parent
    simd_quatd(vector: pose.rotation.vector)         // (x, y, z, w)
    pose.scale
}

// The alpha rule: a translucent colour with no alpha_mode draws blended.
state.entities[0].material?.drawnAlphaMode           // .blend, .opaque, .mask(cutoff: 0.5), …

// Authoring: a batch by name, partial patches merged, refused whole.
let batch = try JSONValue(parsing: #"""
  [{"ModifyEntity": {"id": "lantern",
     "patch": {"transform": {"position": [-12, 0.5, 3]}}}}]
  """#)
switch ingest(state, batch) {
case .ingested(let done):
    done.ops        // to commit: names bound to ids, patches merged whole
    done.state      // the world the batch makes
    manifestText(try toManifest(done.state))  // the head's canonical bytes
case .refused(let errors):
    errors          // one reason per failing op; nothing was written
}
```

Piece by piece, if a package is more than folders for you:

```swift
let base = try parseManifest(baseText)              // snapshots/base.json
let entries = try logText.split(separator: "\n")
    .filter { !$0.isEmpty }
    .map(String.init)
    .map(parseLogLine)
let world = try foldLog(base, entries)               // the world at head
let same = try toManifest(world)                     // a whole manifest again
```

`package.manifest` is the world now — a head-first package's
`manifest.json`, all a viewer needs; `package.base` is
`snapshots/base.json`, what the log folds from. The fold is total
(`toManifest`), `ModifyWorld` applies and inverts, and an entry's
`message` is part of its identity (spec draft 0.3). Authoring is
`ingest` (spec/session.md, "Authoring"): names bound to ids, ids
allocated for spawns that left theirs out, struct patches merged as a
JSON merge patch (`mergePatch`, RFC 7396), read strictly, all-or-nothing,
with `warnings` on the result for what validation warns about in the new
world (a behavior whose target the batch deleted; an `ext-cast`
relationship the batch left dangling, an entity it made and deleted
again included, or wrote to an entity number that no entity holds) — and `manifestText`
writes the head's canonical bytes, the same bytes the Rust and JS
references write.

## Schemas

The normative JSON Schemas ship with the package as SwiftPM
resources, so a consumer validates against its installed dependency
instead of a checkout of the format repository:

```swift
if let url = schemaURL("world.schema.json") {
    let schema = try String(contentsOf: url, encoding: .utf8)
    // hand it to the JSON Schema validator of choice; the package
    // itself stays a reader, not a checker
}
```

`schemaURL` takes the name as the repository's `schema/` holds it:
`"state.schema.json"`, `"extensions/ext-physics.schema.json"`,
`"extensions/ext-cinematography.schema.json"`,
`"extensions/ext-h3.schema.json"`,
`"extensions/ext-atmosphere.schema.json"`,
`"extensions/ext-crowd.schema.json"`,
`"extensions/ext-cast.schema.json"` — byte-identical copies, never
hand-edited; `SchemaFilesTests` fails when they drift, so refresh them
when the schema changes. (The entity-reference list,
`schema/entity-refs.json`, is already embedded as source:
`EntityRefs.swift`.)

## What it carries, what it doesn't

- **Carries** — the document types (identity typed, components and
  `ext-*` fields riding untouched per must-ignore), op classification
  (edits first, the compatibility rule), the fold (all-or-nothing per
  entry and per batch), branching histories (`buildHistory`,
  `foldPath`), the state fold (declared, dotted-map-subkey and
  undeclared keys), and the Authoring profile's batch ingestion
  (`ingest`, `mergePatch`) with the canonical head text (`manifestText`).
- **Poses and behaviors** — the transform convention stated once
  (`Pose`, `Quaternion`: intrinsic XYZ Euler degrees, R = Rx·Ry·Rz,
  parent-relative), and all eight behaviors (`Behavior`, typed with the
  schema's defaults) posed by `WorldMotion` as functions of folded
  time: from the authored transform, in array order, `spin`, `pulse`
  and `swing` about their pivot, a kind it doesn't know carried and
  never run. The spin, swing, pulse, bob and pivot tests mirror the
  reference renderer's (`js/test/behaviors.test.mjs`) number for
  number. The motion behaviors — orbit, look_at, path_follow, bounce —
  follow the proposed spec/world.md "The motion behaviors" with the
  decisions of spec/rfcs/motion-behaviors.md (2026-12-03): the tilt
  tips the orbit plane, a look-at target is located with every look_at
  left out, `center_point` counts only without `center`, a camera
  entity turns its −Z, and a behavior with a non-finite field does not
  run. That last guards in-memory values only: Foundation's
  `JSONDecoder` refuses an out-of-range literal such as `1e400`, so
  `parseManifest` rejects a document holding one, where the JS renderer
  reads infinity and skips that one behavior. `MotionOutcomesTests`
  holds the package to every numeric outcome, the ext-cinematography
  cameras' among them.
- **The draw rules a renderer needs typed** — `drawnAlphaMode` (a
  colour below 1 with no `alpha_mode` draws blended; spec/world.md
  "Conventions"), `unlit`, `reflectance`, and a spot light's
  `innerAngle` / `outerAngle` in radians.
- **Doesn't** — the `ext-physics` solver (the Rust crate owns the
  reference one), schema validation (the schemas themselves ship —
  `schemaURL`; the checker is the consumer's, AJV in CI here), and any
  rendering, audio or asset resolution. The viewer profile's
  must-ignore is the reader's side.

## License

Apache-2.0, like the rest of the repository.
