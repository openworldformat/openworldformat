# openworldformat (npm)

The Open World Format reference package. The core — parse a `.world`
manifest, fold its session log — is pure JavaScript with no dependencies:
the document semantics, exactly as [the spec](https://openworldformat.org)
states them, in the smallest implementation that passes the format's own
tests. The reference three.js renderer rides along under
`openworldformat/render`.

The reference 3D renderer ships in the same package as
`openworldformat/render` (three.js is a peer dependency):

```js
import { createWorldViewer } from "openworldformat/render";
const viewer = createWorldViewer(container, manifest, { assetBase: "assets/" });
```

`createWorldViewer` draws a manifest the way the conformance suite pins
it and returns `sceneInfo()`, `startTour`, `toggleAudio`, `applyOps`
(for live session ops) and `dispose`. Provenance: copied verbatim from
the LocalGPT web viewer, which rendered the suite in production before
this repository existed; when this copy becomes upstream, the LocalGPT
apps consume it from here instead of keeping a second copy.

## Unreleased: a directional light of 0 lux adds no light; a light with no `intensity` is drawn at 1 000 and one below 0 as 0; a `Batch`'s inner ops are taken in order; a name binds to the entity that holds it when the op is taken; `ingest` costs what the batch changes, not the world once per edit

The renderer draws a directional light at its lux over `DIRECTIONAL_LUX`
(10 000 lux is three.js intensity 1) all the way down. Before, it never
drew one below 100 lux, so a light written at 0 lux (a sun below the
horizon) still lit the scene faintly. Point and spot lights are
unchanged. A non-finite `intensity`, which the spec does not speak of,
now passes through as it does for a point or a spot light. `createLight` is
exported from `openworldformat/render` so the calibration can be tested
without a GL context. The package version is unchanged until a release.

A light with no `intensity` is drawn at 1 000 in its unit, the schema's
default, as spec/world.md "Conventions" now states: 1 000 lux for a
directional light (three.js intensity 0.1), 1 000 lumens for a point or
a spot light, converted to candela as any other value is. The renderer
reads an `intensity` of `null` the same way. Before, it drew 10 000 lux
for a directional light and 800 lumens for a point or a spot light. An
`intensity` below 0 is drawn as 0, no light, for all three kinds;
before, it was handed to three.js as written. The definition keeps the
value as written, and a `light_intensity` modulation multiplies the
drawn value, so it keeps a light below 0 dark. An `intensity` that is
not a number (a string) is passed on as before.

`ingest` now takes a `Batch`'s inner ops one at a time, at every depth,
each against a trial that already holds the `Batch`'s earlier inner ops,
as it takes the batch's own ops (spec/session.md, "Authoring"); the
`Batch` still reaches the world whole or not at all. Before, every inner
op was bound and merged against the world as it stood before the
`Batch`, and the `Batch` then applied in one piece: a patch merged into
that world, not into what an earlier inner op made, so of two patches
to one entity's `transform` the second undid the first's change; a name
an earlier inner op gave an entity by renaming it did not bind in a
later one, and the name it renamed away still did; and a name in a
deeper field (a behavior's target) bound against the world after the
whole `Batch`, so it could name an entity a later inner op spawned,
which is now refused. A `Batch` with no `ops` array, `{"Batch": {}}`,
was committed and is now refused; `{"Batch": {"ops": []}}` still
commits. The `ext-atmosphere` authority sees each edit inside a `Batch`
as it sees one sent alone: a `Batch` of [the sun put in the fixed form,
`time_of_day` removed, a `SetEnvironment` with keys] committed before,
its `SetEnvironment` merging the old `time_of_day` back, and is now
refused with "keys need a time_of_day block", as the same three ops
sent one by one are.

`ingest` now binds a name to the entity that holds it when the op is
taken (spec/session.md, "Authoring", step 1), in the batch and inside a
`Batch` alike. Before, a name the batch had spawned kept naming the
spawned entity for the rest of the batch, even after a rename or a
delete had taken the name away. A batch that spawned `post`, renamed it
`pole` and then moved `post` committed and moved the pole; it is now
refused (`no entity is named "post"`), as the same ops on an entity of
the world are. Where a rename had given the name to another entity, the
later op went to the spawned one and now goes to the one that holds the
name: of spawn `post`, rename it `pole`, rename `lamp` to `post`, delete
`post`, the pole was deleted and the lamp kept, and now the lamp is
deleted. A name the batch spawned and deleted was refused with `no
entity <id>`, the id the spawn got, and now with `no entity is named
"post"`; once a rename has given it to another entity, the batch commits
on that entity. A refused spawn no longer leaves its name bound for the
batch's later ops. One refused because its id is taken left the name on
that id, so a later op by the name went to the entity holding the id and
listed no reason (spawn `post` with id 1, then move `post`: one reason
before, two now); one refused because its name is held left the name on
an id never made, so a later op by the name was refused with `no entity
<id>`, and now binds to the entity holding the name and lists none. A
spawn inside a refused `Batch` left its name the same way. The
receipt's `spawned` and the id a spawn gets are unchanged.

`ingest` now costs about the batch's own edits plus the size of the
world, not the world once per edit: one copy of the world per call,
each edit applied to it in place and a refusal undone from a journal,
instead of a fresh deep copy, a rebuild of the three indexes and two
full atmosphere walks for every edit. Refusal and warning sentences are
unchanged for batches the format can express. Caller-visible
differences: one object used in two places of a batch now reads, at
both places, as the plain JSON text of the batch (so an `ops` array
carrying a named key loses that key, as JSON text would); the returned
`state` and the returned `ops` share no object; and `Batch` groups nest
at most 1 024 deep — a deeper nest is refused with "Batches nest more
than 1024 deep", replacing the engine-dependent stack-depth refusal a
deep nest used to meet.

## Install

```bash
npm install openworldformat
```

## Use

```js
import { parseManifest, parseLogLine, foldLog, toManifest } from "openworldformat";

// A head-first package: manifest.json is the world now; a viewer stops here.
const world = parseManifest(await fs.readFile("world/manifest.json", "utf8"));

// The log folds over snapshots/base.json back to it.
const base = parseManifest(await fs.readFile("world/snapshots/base.json", "utf8"));
const entries = (await fs.readFile("world/ops.jsonl", "utf8"))
  .split("\n")
  .filter((l) => l.trim() !== "")
  .map(parseLogLine);

const state = foldLog(base, entries);
state.entities; // the world at head revision
state.appliedEdits; // how many edits the log held
toManifest(state); // the whole manifest again — the fold is total
```

The fold applies the spec's rules: only `edit` ops change the document;
`tool`, `input`, `state` and `clock` fold to nothing; a `Batch` applies
all-or-nothing; ids and names stay unique; deleting an entity deletes its
descendants; it stops at the first entry that no longer applies.

## Types

The package ships TypeScript declarations, and the source stays what it
always was: the types are JSDoc in the JavaScript, checked `strict` and
emitted to `dist/*.d.ts` by `npm run build:types` (publishing runs it —
`prepublishOnly`). No build step touches the code that runs.

```ts
import { foldLog, type WorldManifest, type LogEntry } from "openworldformat";
```

The exported types speak the schema's language — `Vec3`, `WorldEntity`,
`WorldManifest`, `LogEntry`, `FoldState`, `SimulationResult`,
`ViewerOptions` — so `state.entities[0].transform?.position` is a
`Vec3`, not `any`. `openworldformat/physics` follows the same rule.
Checking code that uses `openworldformat/render`'s types also needs
`@types/three` (a dev dependency, like it is here); the runtime is
unchanged — peer `three`, nothing else.

## Schemas

The normative JSON Schemas ship with the package, so a consumer
validates against its installed dependency instead of a checkout of
the format repository:

```js
const worldSchema = require.resolve("openworldformat/schema/world.schema.json");
const stateSchema = require.resolve("openworldformat/schema/state.schema.json");
// …and the extension schemas:
// openworldformat/schema/extensions/ext-physics.schema.json
// openworldformat/schema/extensions/ext-cinematography.schema.json
// openworldformat/schema/extensions/ext-h3.schema.json
// openworldformat/schema/extensions/ext-atmosphere.schema.json
// openworldformat/schema/extensions/ext-crowd.schema.json
// openworldformat/schema/extensions/ext-cast.schema.json
```

They are byte-identical copies of the repository's
[`schema/`](../schema/) — never hand-edited;
`js/test/schema-files.test.mjs` fails when they drift, so refresh them
when the schema changes. (The entity-reference list,
`schema/entity-refs.json`, is already embedded as generated source:
`src/entity-refs.mjs`.)

## API

| Export | What it does |
|---|---|
| `parseManifest(json, opts?)` | parse and version-check a world document (`{strict: true}` for authoring tools) |
| `parseLogLine(line, opts?)` | parse one `ops.jsonl` line, ops classified (strict refuses unknown shapes) |
| `classifyOp(op)` | recognize an op by shape — edits first |
| `opKindShapeOk(kind)` | the shape collision rule: edits PascalCase, history kinds lowercase |
| `editOps(entry)` | an entry's edits, in order |
| `foldLog(manifest, entries)` | the document at the last entry (the linear fold) |
| `toManifest(state)` | the fold's state as a whole manifest — `toManifest(foldLog(m, []))` is `m` again |
| `ingest(state, batch)` | the Authoring profile: a batch by name, partial patches merged, read strictly, all or nothing; `warnings` on the result for what validation warns about in the new world (a behavior whose target the batch deleted) |
| `mergePatch(current, change)` | JSON Merge Patch (RFC 7396), as ingestion applies it |
| `manifestText(manifest)` | the canonical text an authority writes (byte-identical to the Rust reference's) |
| `buildHistory(entries)` | ids, parents, children and tips of a branching log |
| `foldPath(manifest, entries, tip?)` | the document at a tip — fork anywhere, fold that path |
| `foldState(stateDoc, entries)` | the game state at the last entry (declared fields, map subkeys, tolerant of the undeclared) |
| `canonicalJson(value)` | deterministic serialization — sorted keys, no whitespace — the hash input |
| `computeEntryId(entry)` | `sha256:<hex>` of the canonical entry, its own `id` excluded |
| `computeInverse(op, state)` | the inverse of one edit op — undo is appending it |
| `mergeBranch(state, entries)` | remap a branch's colliding ids onto the main head, rewriting every reference |
| `snapshotFilename(entryId, revision)` | where a snapshot lives, the entry id sanitized |
| `compactPackage(packageJson, headRevision)` | the `package.json` half of compaction (`base_revision` to head) |
| `extProvenance(manifest)` | read `meta["ext-provenance"]` lineage, or null |
| `SUPPORTED_SCHEMA_VERSION` | the manifest schema this reads (3) |
| `SUPPORTED_FORMAT_VERSION`, `BASE_SNAPSHOT` | the package format (2, head-first) and where its base lives |
| `WORLD_PATCH_KEYS` | the fields `ModifyWorld` reaches |
| `MAX_ENTITY_ID` | the id ceiling, 2^53 − 1 |
| `REGISTERED_EXTENSIONS` | the extensions the registry has accepted |

The fold binds by-name behavior references to ids at ingestion (a later
rename can't re-bind them), refuses ids past `MAX_ENTITY_ID`, and stops
at the first entry that no longer applies — the rules
[the spec](https://openworldformat.org) states. Strict mode is for
authoring tools and validators; runtime consumers keep must-ignore.

## The physics extension (`openworldformat/physics`)

The reference implementation of [`ext-physics`](../spec/extensions/physics.md)
0.1: bodies are declared, never simulated by the document — but the
contract needs an executable half, and this is it.

```js
import { simulatePhysics, trajectoryOp, foldTrajectories, runOutcomes }
  from "openworldformat/physics";

const sim = simulatePhysics(manifest, { until_s: 6 }); // deterministic
sim.contacts;  // impacts: {t_s, body, other, position, normal_speed}
sim.resting;   // where each dynamic body ended up
const op = trajectoryOp(sim);       // the playback op — ≤10 Hz samples
const track = foldTrajectories(entries); // scrub it back, no solver
runOutcomes(manifest, outcomesDoc); // the conformance assertions
```

The solver is deliberately minimal — spheres against floors and
axis-aligned statics, fixed 1/120 s semi-implicit Euler, sleep on rest —
so the conformance outcome assertions run anywhere and in CI. It is
reference-grade, not production physics; conforming engines use real
ones. Deterministic within an engine (no randomness, document order,
IEEE-754 doubles); across engines, only the semantic contract holds —
never bit-exact, per the spec.

## The geo frame extension (`openworldformat/h3`)

The reference half of [`ext-h3`](../spec/extensions/h3.md) 0.1
(proposed): an entity's H3 cell and integer transform are authoritative,
and the core transform a flat reader draws is derived from them. This
module is the derivation — the unit table, the quantisation the
producing format uses, the block readers, the tangent-plane math, and
the conformance outcome runner. No H3 library is embedded: cell centres
come in as `{lat, lng}` or `[lat, lng]` from whatever `cellToLatLng` you
have.

```js
import { placementOf, frameOf, deriveTransform, quantizeTranslation, runOutcomes }
  from "openworldformat/h3";

const placement = placementOf(entity);          // {cell, resolution, body, translation, rotation, scale} | null
const frame = frameOf(manifest);                // the environment's origin cell, or null
const t = deriveTransform(originLatLng, cellLatLng, placement); // {position, rotation_degrees, scale}
quantizeTranslation(0.75, 15);                  // 128 — hundredths of an edge at resolution 15
runOutcomes(manifest, outcomesDoc);             // conformance/outcomes/h3.json
```

The renderer (`openworldformat/render`) also draws the `Prism` shape,
and exports its normative triangles as plain arrays
(`prismTriangles`): the first cap vertex on +X, outward winding, flat
caps. The renderer stays one file plus `cinematography.js` wherever it
is vendored.

## The atmosphere extension (`openworldformat/atmosphere`)

The reference evaluator of [`ext-atmosphere`](../spec/extensions/atmosphere.md)
0.1 (experimental): what a reader that claims the extension draws from at a
time `t`, the seconds of folded time since load — the same `t` the
motion behaviors use. One pure function: no clock, no state, no
stepping.

```js
import { environmentAt } from "openworldformat/atmosphere";

const at = environmentAt(manifest, t); // a manifest or a fold state
at.hour;               // wrap(start_hour + rate × t / 3600), in [0, 24)
at.sun;                // null, or {id, direction, illuminance, color}
at.background_color;   // and zenith_color, horizon_color, ambient_color,
at.fog_density;        //   ambient_intensity, fog_color: keyed by hour
```

`sun.direction` is the beam, the way the light travels in world space
(+X east, +Y up, −Z north), as a light's own `direction` is; its
`illuminance` is after the keys and the horizon step. The block wins:
the light's `direction` and `intensity`, `meta.time_of_day` and any
core value a key carries are never read. A value it cannot read is
skipped as the page's "Values a reader cannot read" says; it never
throws. It is a reader, not an authority. `test/atmosphere-outcomes.test.mjs`
runs it against the extension's conformance outcomes
(`conformance/outcomes/atmosphere*.json`).

The package's `ingest` is the extension's implementing authority
(the page's "Intake"): it refuses a block that breaks a value rule, with
a JSON pointer, and a batch that leaves keys or an hour-form sun with
no `time_of_day` block, two sun blocks, or a sun block off a directional
light, whichever participant the batch changed; and it evaluates every
world a batch leaves with `environmentAt` at `t = 0` and warns on the
receipt about each at-rest copy that is untrue or absent. Its cases are
`conformance/authoring/ext-atmosphere.json`.

## The crowd extension (`openworldformat/crowd`)

The reference evaluator of [`ext-crowd`](../spec/extensions/crowd.md)
0.1 (experimental): where a reader that claims the extension draws a
crowd's members at a time `t`, the seconds of folded time since load —
the same `t` the motion behaviors use. One pure function: no clock, no
state, no stepping.

```js
import { crowdAt } from "openworldformat/crowd";

const crowd = crowdAt(manifest, 30, t);  // a manifest or a fold state, an entity or its id
crowd.draws;                // count + 1 PCG32 outputs: draws[0] gives u₀, draws[i + 1] member i's
crowd.members[i].position;  // in the crowd entity's frame
crowd.members[i].yaw;       // degrees about the entity's +Y
crowdAt(manifest, 30, t, frame).members[i].origin; // world space, from the entity's posed transform
```

`crowdAt` returns `null` — no crowd, the entity drawn as a plain
entity — for a block it cannot read, as the page's "Values a reader
cannot read" says; it never throws on a block. `t` is a number, the
seconds of folded time. On a route that reads `t`, where a member's arc
length (before or after the fold) or position does not come out as a
finite number in double precision, it returns `null`, no crowd at that
`t` — for example a `t` that is not finite, a `speed × t` that
overflows, or coordinates and a width too large — so no member is
returned with a position or a yaw that is not finite. `t` is read only
on a route of two points or more whose length, measured as the core
measures a length, is above 1e-9 m and finite; an area, and a route of
fewer than two points or of no length (a length that overflows
included), do not read it, and their members stand where they stand at
every `t`. `frame` is
the crowd entity's posed world transform at the same `t`, sixteen
finite numbers in column-major order (a three.js `Matrix4`'s
`elements`), in an array or a typed array; anything else gives no
`origin`. The package has no one call
that returns it: `posedLocal` in `render.js` gives one entity's posed
local transform, and takes the renderer's record of the entity (a
three.js object, its behaviors built by `makeBehavior`), not a world.
The repository's own way to compose it through the posed parents is
the test helper `js/test/posed-frame.mjs`, which the crowd tests use;
it is not exported. Without a frame, and on an entity that also carries
an `ext-npc` block, whose walk this package does not evaluate, `origin`
is `null`. The package computes where the members stand; its viewer
still draws the crowd entity's body once.
`follows_ground` and `ground_offset` are returned for a reader with a
walkable surface; the positions keep their own height. It is a reader,
not an authority: nothing here reads the block strictly.

## Test

```bash
npm ci
npm test
```

`npm ci` comes first: the renderer tests import `three`, a dev
dependency.

Tests fold the repository's own `examples/hello-world` package and pin
the compatibility rules (old-format lines, history kinds, torn lines).
Apache-2.0.
