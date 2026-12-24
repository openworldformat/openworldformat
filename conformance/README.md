# Conformance worlds

Behavior is specified by what these worlds render to. An implementation
claiming a profile renders the worlds of that profile; "renders" means
the same scene, within the tolerance the format's conventions allow
([spec/world.md](../spec/world.md)). Tolerance: rendered geometry must fall within a 1mm bounding box difference, and colors within 1/256 sRGB threshold.

| World | Covers |
|---|---|
| `shapes.json` | every parametric shape but the prism, which has its own world, on a ground plane under a sun |
| `materials.json` | PBR parameters, alpha modes, a translucent colour with no mode (drawn blended), emissive |
| `lights.json` | directional, point, spot; intensity units |
| `behaviors.json` | all behavior types running from load; the pivots — a blade that wheels about its base on an axle, a sign that swings from its hook, a block that breathes on the ground |
| `hierarchy_tours.json` | parenting, camera, tour waypoints |
| `hierarchy_rotations.json` | verifies intrinsic XYZ Euler composition and rotated parent-child hierarchies |
| `textures.json` | texture maps (`assets/textures/`) |
| `instances.json` | creations instanced with per-part overrides |
| `triggers.json` | every trigger event and action |
| `soundtrack.json` | soundtrack curves, modulations |
| `physics.json` | the `ext-physics` extension, drawn at rest |
| `cinematography.json` | a set with cameras and shots; the `ext-cinematography` extension's outcomes pair with it |
| `cinematography-parents.json` | `ext-cinematography` cameras that no aim overrides, under a turned, a mirrored and a stretched parent: each looks down its −Z composed through its parents' rotations, never their scale (proposed for the extension's 0.5); the extension's static outcomes pair with it |
| `cinematography-parents-tracks.json` | an `ext-cinematography` camera on a tracked rig, turning with the rig's sampled rotation (proposed for the extension's 0.5); the extension's timed outcomes pair with it |
| `prism.json` | the `Prism` shape: every side count beside a cylinder for scale, a column, a tile, one on its side ([spec/world.md](../spec/world.md), "The geometry of the shapes") |
| `h3.json` | the `ext-h3` extension: a terrace pinned to H3 cells, drawn flat by a reader without it; the extension's outcomes pair with it |
| `motion.json` | the motion behaviors' harder cases: a look-at under a turned parent aiming at a moving target listed after it, behaviors composed in array order, an orbit naming both centres (deliberately against the writer rule, to pin the reader), non-Y orbit axes, negative speeds, bounces on a path and on the defaults, paths too short to follow, vertical look-ats, an oriented ping-pong, look-at targets under an aiming turret and in a mutual pair, a bob along a non-unit axis on a turned entity, an orbit about an axis of no length; its outcomes pair with it |
| `crowd.json` | the `ext-crowd` extension: the page's campfire crowd and stall queue, an inward ring on an entity turned, offset and scaled unevenly, an outward ring under a carousel that orbits and spins, a crowd of one, a closed procession whose first segment is vertical, a backward line on an open route with vertical segments, and a post, a route of one point; a reader without the extension draws each body once, at its entity's origin; its outcomes pair with it |
| `cinematography-motion.json` | `ext-cinematography` cameras under the motion behaviors, which turn their −Z (proposed for the extension's 0.5): aiming at a moving target, on an oriented loop, straight down, and at a target on their own origin; the extension's outcomes pair with it, and a renderer without the extension draws the set |
| `extension-keys.json` | `ext-*` keys on `meta` (an `ext-game` declaration and an `ext-about` setting), on a creation definition, its part and an entity (an `ext-about` description on each; an `ext-cast` block on the part, without relationships, and on the entity, with a relationship): it pins that every key is carried through a read and the fold ("The fold is total", below). With the `ext-about` cases in `authoring/cases.json`, it is that extension's round-trip test, and with the `ext-cast` cases there, `ext-cast`'s |
| `atmosphere.json` | the `ext-atmosphere` sketch's world: a sunset sky with both stops, a day from 17:00 running at 60, four keys, a sun in the hour form at latitude 30, and every covered at-rest copy written unrounded; a reader without the extension draws it at 17:00, at rest; its outcomes pair with it |
| `atmosphere-day.json` | an `ext-atmosphere` equatorial day: a sun at latitude 0, declination 0, illuminance 10 000, no keys, the day from midnight at 60; its outcomes fold the variants (a day held still, a fixed sun, wrapping days, edits to the rate) over it |
| `atmosphere-keys.json` | `ext-atmosphere` values by hour: a sky with both stops, keys carrying the fog density, the horizon colour and the ambient colour on different hours, no sun; its outcomes pair with it |

`assets/textures/` holds the checker and grid textures `textures.json`
references. Worlds referencing `assets/` are packages in miniature: the
same path rule as a full `.world`.

`outcomes/` holds outcome assertions, the conformance form for things
that cannot be pixel-diffed. `outcomes/physics.json` pairs with
`physics.json`: a renderer without the extension draws the world at
rest (that is its conformance), while an engine claiming `ext-physics`
passes the assertions — contact, rest, bounces — under simulation or
scrubbed playback ([spec/extensions/physics.md](../spec/extensions/physics.md)).
`outcomes/cinematography.json` pairs with `cinematography.json` the
same way: derived field of view, frame membership and the shot list,
checked by math alone
([spec/extensions/cinematography.md](../spec/extensions/cinematography.md)).
`outcomes/cinematography-parents.json` pairs with
`cinematography-parents.json` in the same static kinds, and
`outcomes/cinematography-parents-tracks.json` with
`cinematography-parents-tracks.json` in the timed `view` kind of
`outcomes/cinematography-tracks.json`: an unaimed camera's view composed
through its parents' rotations, proposed for the extension's 0.5
([spec/rfcs/camera-parents.md](../spec/rfcs/camera-parents.md)), and not
cases of 0.3 or 0.4. The four camera evaluators run the static pair; the
Rust reference, the only track evaluator, runs the timed one.
`outcomes/h3.json` pairs with `h3.json`: the core transform of every
placed entity is derived from its H3 cell and integer transform, and
checked from both ends — the derivation and what the producer wrote —
with the cells' centres carried as data, since no reference embeds an
H3 library ([spec/extensions/h3.md](../spec/extensions/h3.md)).
The reference solvers run them in CI (`npm test` in `js/`, `cargo test`
in `rust/`).

`outcomes/behaviors.json` pairs with `behaviors.json`,
`outcomes/motion.json` with `motion.json`, and
`outcomes/cinematography-motion.json` with `cinematography-motion.json`
(an `ext-cinematography` case, which a renderer without the extension
skips): the poses of `orbit`,
`path_follow`, `bounce` and `look_at` at stated times, in closed form
([spec/rfcs/motion-behaviors.md](../spec/rfcs/motion-behaviors.md),
proposed, its decisions taken on 2026-12-03). Their assertions are two kinds of their own, shaped
like `ext-cinematography`'s `pose` and `origin` but not the same: every
behavior is applied, and rotations compare as rotations.

| Assertion | Checks |
|---|---|
| `posed` | an entity's pose relative to its parent at `time_s` (seconds of folded time from load), every behavior applied in array order: `position` and `scale` component by component, and `rotation_degrees` (intrinsic XYZ) by the angle between the two rotations, so any triple naming the same rotation passes |
| `posed_origin` | an entity's origin in world space at `time_s`, through its posed parents, component by component |

A file's top-level `tolerance` holds `length` (metres, and scale
factors) and `angle_degrees`; an assertion may carry its own. Absent,
they are 1e-4 and 1e-3. A float32 pipeline meets them: the generator
below, rounding the fields, the time and every operation to float32,
measures a worst error of 3.0e-6 m and 1.3e-5° over every assertion,
while the smallest error of the defects the JS renderer had before its
fix was 1.8 mm.
`outcomes/generate-motion.mjs` writes the three files, the same bytes every
run, from an evaluator written from the RFC's formulas
(`node conformance/outcomes/generate-motion.mjs`; `--check` fails if a
file is stale, `--f32` prints the float32 measurement). The Swift
package runs them (`swift test`), and so does the JS renderer
(`js/test/motion-outcomes.test.mjs`, ticking its behaviors as the
viewer's frame loop does); both pass every one.

`outcomes/crowd.json` pairs with `crowd.json`: where the members of an
`ext-crowd` crowd stand at stated times
([spec/extensions/crowd.md](../spec/extensions/crowd.md),
experimental), the page's two worked examples and the cases its
"Conformance" lists, with variants as ops. A reader without the
extension draws each body once and skips the file. The kind is one of
its own; an assertion is `{"crowd_member": {...}}`:

| Field | Required | Checks |
|---|---|---|
| `entity` | yes | the crowd entity, by name |
| `member` | yes | the member's index `i`, from 0 |
| `time_s` | yes | seconds of folded time from load at which the crowd is evaluated |
| `ops` | no | ops folded over the paired world first, as `environment_at` defines them (below); absent, the world as authored is evaluated |
| `position` | no | member `i`'s position in the crowd entity's frame, component by component |
| `yaw_degrees` | no | member `i`'s yaw about the crowd entity's +Y, compared on the circle — the smaller of `d mod 360` and `360 − d mod 360` for a difference `d` |
| `origin` | no | member `i`'s origin in world space: the crowd entity's posed transform at `time_s`, as `posed_origin` reads it (through its posed parents, every behavior applied), applied to `position` — a child's position, so the entity's scale stretches it — component by component |
| `first_draw` | no | the generator's first output, the one `u₀` comes from, shared by the whole crowd: PCG32 as `ext-npc` pins it, started from the block's `seed`, as an unsigned 32-bit integer written in decimal; compared exactly. `u₀` is `first_draw / 2³²` |
| `member_draw` | no | member `i`'s own output, the `(i + 2)`-th, the one `u_{i+1}` comes from, written and compared as `first_draw`; `u_{i+1}` is `member_draw / 2³²` |
| `tolerance` | no | the assertion's own `length` and `angle_degrees` |
| `case` | no | a label for the reader; never compared |

The file's top-level `tolerance` holds `length` (metres) and
`angle_degrees`, as `posed`'s does; an assertion may carry its own.
Absent, they are 1e-4 and 1e-3. A tolerance, the file's or an
assertion's, is an object holding no key but `length` and
`angle_degrees`, each a finite number of 0 or more where present; either
may be absent and then takes the default, and anything else fails. An
assertion fails when the crowd does not read as a crowd or has no member `i`, so one that carries none of
the optional fields asserts that member `i` exists; and it fails when
it carries a field this table does not name, so a misspelt expected
value is never passed unasserted. A file with no assertions fails, as
does an assertion without its three required fields or with a
`position` or an `origin` that is not three numbers. Each op of an
assertion must change the folded world, or the assertion fails: an op
the fold does not apply (a misspelt kind, an entry that is not an op)
would otherwise pass every assertion whose expected values equal the
authored crowd's. A runner cannot catch an op that applies and misses
— a misspelt key inside its patch, an edit of another entity — where the
rule asserted is that something is ignored; the generator writes each
assertion's ops and expected values together, from the same case. The
ops include the rows of the page's "Values a reader cannot read" an assertion can
pin: a count above 4096 (clamped), a facing an area does not list
(random), a facing on a route (ignored), a crowd beside `ext-npc`
(position and yaw as without it, no origin asserted), a width and a radius below
0 (0) and an unknown key (ignored). They also include the field table's
default of an absent seed (0); the "Route" section's rules for a route
of no length (two points at one place, and two points 0.5 nm apart
along a horizontal direction, with a width) or of no points, and for a
route at speed 0, which stands; a crowd entity with a behavior of its
own, its members' origins; and a member with no horizontal offset,
which faces as random. The rule for a route whose length overflows has
no assertion in the file: a number whose square overflows a double is
too large to be a float32 number, so a reader that holds a point in
float32 reads it as a non-finite number, which the page makes no crowd;
the JS package's unit tests pin the rule. Ops fold without intake,
so they can leave blocks an implementing authority would refuse, while
the world, as written, is one it would accept.

Every run of the generator, `--check` included, evaluates every
assertion again in float32 (the fields, the time and every operation
rounded) and refuses to write the file, or fails, when one leaves the
tolerance, or when a number the page's row on a non-finite number names
is not finite in float32, where a float32 reader has no crowd; a case
whose coordinates float32 rounds across a rule is refused there. Before that, four guards on the double-precision values
refuse a case that sits near a rule's threshold, where float32 and
double can fall on different sides: a route member within 1e-3 m of a segment's end, the
route's start or its end, before or after the fold of `s` into
`[0, L)`; a route whose length is within 1e-10 m of the 1e-9 m of a
route of no length, on either side; a segment of a route long enough to
read its yaws whose horizontal length is above 0 and below 1e-6 m, near
the 1e-12 m below which it borrows a yaw; and an area member facing
inward or outward whose horizontal offset is above 0 and below 1e-6 m,
near the 1e-12 m below which it faces as random.
`outcomes/generate-crowd.mjs` writes the world and the file, the same
bytes every run, from an evaluator written from the page's formulas —
and from [spec/world.md](../spec/world.md)'s `spin` and `orbit` for the
moving parent — that imports nothing from any reference
(`node conformance/outcomes/generate-crowd.mjs`; `--check` fails if a
file is stale or a case leaves the tolerance in float32, `--f32` prints
the float32 measurement). Rounding the
fields, the time and every operation to float32, the worst error over
every assertion is 4.0e-6 m of position, 4.3e-6 m of origin and
9.5e-5° of yaw. Float32 is not enough for a large area crowd: the
angle `i × γ` grows with the member's index. `--f32` also evaluates an
area crowd of 4096 in a circle of radius 2 m, every operation rounded
to float32, for each seed the generator names: for every one of them a
member's position leaves the tolerance, the first between member 435
and member 739, while over members 0 to 11 the error stays below
3.2e-7 m. The page computes positions and facings in double precision
("Time, replay and strict determinism"), and the cases assert area
members 0 to 11 only. The JS package runs the file
(`js/test/crowd-outcomes.test.mjs`, over `crowdAt`, with the posed
transform from its renderer's pose code) and passes every assertion;
the other references fold and validate the world and evaluate nothing.

`outcomes/atmosphere.json`, `outcomes/atmosphere-day.json` and
`outcomes/atmosphere-keys.json` pair with the three `atmosphere` worlds:
the hour, the sun and the keyed values of the `ext-atmosphere`
extension at stated times ([spec/extensions/atmosphere.md](../spec/extensions/atmosphere.md),
experimental), cases 1 to 10 of its RFC
([spec/rfcs/environment-state.md](../spec/rfcs/environment-state.md),
"Conformance"); each assertion names its `case`. A reader without the
extension draws the worlds at rest and skips the files. The kind is
one of its own:

| Field | Required | Checks |
|---|---|---|
| `time_s` | yes | seconds of folded time from load at which the world is evaluated |
| `ops` | no | ops folded over the paired world first (below); absent, the world as authored is evaluated |
| `hour` | no | the hour, `wrap(start_hour + rate × t / 3600)`, compared on the 24-hour circle — the smaller of `d mod 24` and `24 − d mod 24` for a difference `d` — so an expected 0 passes 23.9999999 |
| `sun.direction` | no | the beam of the driven sun: the way its light travels in world space (+X east, +Y up, −Z north), the negation of the direction toward the sun, a unit vector; compared by the angle between the two directions |
| `sun.illuminance` | no | the driven sun's brightness in lux after the keys and the horizon step, passing when the absolute difference is at most `intensity_relative` times the expected value's magnitude or `intensity_absolute`, whichever is larger |
| `sun.color` | no | the driven sun's colour after the keys, component by component |
| `ambient_intensity` | no | compared as `sun.illuminance` is |
| `fog_density` | no | absolute difference |
| `background_color`, `zenith_color`, `horizon_color`, `ambient_color`, `fog_color` | no | the evaluated value (the background is the horizon colour wherever the sky or a key carries one), component by component |
| `case` | no | the RFC's case number, for the reader; never compared |

An assertion is `{"environment_at": {...}}`. Every field but `time_s` is
optional, and a field that is absent is not asserted: a sun on the
horizon step carries its `direction` and no `illuminance`, since no case
asserts a brightness where float32 and double disagree on the sign of
`U` (the generator refuses to write one within 1e-3 of the step). The
file's top-level `tolerance` holds `hour` (hours), `angle_degrees`,
`intensity_relative`, `intensity_absolute`, `density` and `color` (an
sRGB component); an assertion may carry its own. Absent, they are 5e-5,
1e-3, 1e-6, 1e-3, 1e-6 and 1e-4, the page's figures. Expected values are
computed in double precision.

**`ops`.** The ops are in committed form, as a log holds them: a
`SetEnvironment` carries the whole environment, a `ModifyEntity` whole
values for what it replaces (here, the light's whole `ext-atmosphere`
block). A runner folds them in order with its own fold, as the ops of
one log entry over the paired world, and evaluates the result at
`time_s`; an assertion with no `ops` evaluates the world as authored.
The world the ops leave may hold stale at-rest copies, which a claiming
reader never reads: the cases that move `start_hour` leave
`meta.time_of_day` and the light's `direction` and `intensity` as
authored, on purpose. Ops fold without intake, as a merge does, so they
can leave what an implementing authority would refuse: case 9's key
carrying `background_color` beside the horizon stops arrives that way,
while all three worlds, as written, are ones an implementing authority
would accept. Case 10 is an assertion at `time_s` 0 whose expected
values are the sketch world's own copies, so a claiming reader's
evaluation must equal them.

`outcomes/generate-atmosphere.mjs` writes the three worlds, their
copies computed from its own evaluation, and the three files, the same
bytes every run, from an evaluator written from the page's formulas
that imports nothing from any reference
(`node conformance/outcomes/generate-atmosphere.mjs`; `--check` fails if
a file is stale, `--f32` prints the float32 measurement). Rounding the
fields, the time and every operation to float32, the worst error over
every assertion is 3.7e-6° of direction, 2.4e-8 of a colour component
and 3.4e-10 of density, and none in the hour, the illuminances or
`ambient_intensity`; over a grid of days with |rate × t| ≤ 432 000 the
hour's worst float32 error is 1.95e-5 h, inside 5e-5. At hour 6 on the
equator `U` is 6.1e-17 in double and −4.4e-8 in float32. The JS package
runs them (`js/test/atmosphere-outcomes.test.mjs`, over `environmentAt`)
and passes every one; the other references fold and validate the worlds
and evaluate nothing.

`geometry/shapes.json` is the geometry parity fixture
([spec/world.md](../spec/world.md), "The geometry of the shapes"): for
one instance of every shape, the exact bounds its mesh must have, the
format's box, and landmark points that must be vertices — which way the
wedge faces, where the apex is, the plane the torus lies in, the prism's
first vertex, a polyhedron's orientation. The JS renderer runs it in CI
(`js/test/geometry.test.mjs`), the Rust reference checks the boxes
(`rust/tests/geometry.rs`), and any renderer can run it: a mesh that
fails a landmark is a different shape, whatever its dimensions say.

Each world is a complete `manifest.json` — also valid base worlds for
session tests. License: Apache-2.0, from the LocalGPT conformance suite.

## Rules every reference runs

Beyond rendering, two rules hold for the documents themselves
([spec/session.md](../spec/session.md), [spec/package.md](../spec/package.md)):

- **The fold is total.** Every world here, and every example package's
  base and head, folds with an empty log back to itself — up to names
  bound to ids, entity order, absent-versus-`null`, numbers by value,
  and `next_entity_id` at its effective value.
- **Head-first.** Every example package's `manifest.json` is the fold of
  its log over `snapshots/base.json` to `main`, `package.json` names its
  bytes in `world_sha256`, and it is in canonical text.
- **Merges agree.** Every merge case in `merge/cases/` merges to the
  same rewritten entries and the same head, in every reference.

## Merge cases

`merge/` holds the shared merge corpus ([spec/session.md](../spec/session.md),
"The merge rules, exactly"). Each case in `merge/cases/` is one JSON
file: a `base` world, the `main` line's entries, the `branch`'s entries,
and the `expected` half — the merge's remap table, the rewritten branch
entries, and the fold of main plus the merged branch as canonical text.
Expected results come from the JS reference: `node merge/generate.mjs`
regenerates the corpus (seeded; same code, same cases), and every
reference runs every case in its own test suite. A reference that
disagrees fails its own CI, which makes the corpus a differential test
without a cross-language harness. The hand-written cases, one per rule,
include `extension-refs.json` (an `ext-cinematography` camera's
references) and `ext-cast-refs.json` (an `ext-cast` relationship's `to`,
in a spawn and in a patch): an extension's marked field rewrites through
a colliding id like the core's.

## Adding a case

Spec changes that alter what a renderer draws require new or changed
cases here, in the same PR ([CONTRIBUTING.md](../CONTRIBUTING.md)).
A case states, in its `meta.description`, exactly what it pins.

## Asset content addressing

`asset-addressing/cases.json` pins the package's asset rules
([spec/package.md](../spec/package.md), "Assets"; the RFC is
[spec/rfcs/asset-content-addressing.md](../spec/rfcs/asset-content-addressing.md)).
Its sections:

- `fields` — the fields that name a file: scope, path, kind, and the key
  that records a `sha256`.
- `paths` — safe paths (`ok`), and unsafe ones with the rule each breaks;
  where a path breaks several, its `note` says so and the expected rule is
  the first in the spec's order.
- `naming` — the stored name from a digest and a source path, or `error`;
  every stored name must also pass the path rules.
- `recognition` — the digest a reference promises, or `null` for a
  readable name.
- `references` — a reference and its recorded `sha256`, checked without
  the file, and the outcome.
- `digests` — a reference checked against its bytes (a conformance
  texture, or text), and the outcome.
- `normalize` — a claimed `sha256` and the digest an authority may
  normalise it to, or `null`.
- `walks` — a manifest and a `Batch` op, with every reference a walk
  must visit: JSON pointer, kind, path. Compare them as multisets: the
  order a walk visits references in is not normative. The `Batch` holds
  fields no walk may visit (a `ModifyWorld` patch's `entities`, a mesh
  beside an emitter's audio, a soundtrack beside `SetAmbience`'s and
  `SetCamera`'s fields).
- `authoring` — batches over a base world that an authority's ingest
  must commit or refuse, in the shape of `authoring/cases.json`. They
  check only what needs no file: no storing, no missing-file check, no
  bytes. An authority checks the references the op itself sends, so the
  base holds legacy references (a prefixed texture, soundtrack and
  emitter file) that edits not sending them must leave alone.
  `errors_contain` names a JSON pointer and the offending value, never a
  reference's own wording. `committed-or-refused` is for normalising,
  which an authority MAY do: one that normalises commits and meets
  `ops`; one that does not refuses and meets `errors_contain`. The
  section sits here rather than in `authoring/cases.json` because only
  the Rust reference's ingest applies the asset rules so far; the other
  references' authoring runners would fail it.

**Outcomes.** For each reference, the first that holds, in this order
([spec/package.md](../spec/package.md), "Verifying"):

| Order | Outcome | Meaning |
|---|---|---|
| 1 | `unsafe-path` | the path breaks a path rule; it is never resolved |
| 2 | `prefixed` | the first segment is `assets`; it resolves as written, to `assets/assets/…` |
| 3 | `not-a-digest` | a recorded or given `sha256` is not 64 lowercase hex characters |
| 4, without the file | `name-disagrees` | a hash-named path and its recorded `sha256` name different digests |
| 4, with the file | `missing` | the file is not there (a host's outcome; no case needs bytes it lacks) |
| 5, with the file | `name-mismatch` | a hash-named file's bytes do not hash to its name — corrupt |
| 6, with the file | `recorded-mismatch` | a mesh's recorded `sha256` is not its bytes' digest — corrupt |

`ok` is the reference holding. `name-disagrees` is the outcome only when
the file is not read (`references`); with the bytes (`digests`), a name
that disagrees with its record is `name-mismatch` or
`recorded-mismatch`. A verifying reader reports every outcome but `ok`,
and none is a hard error on open. **Rules**, in the order they are
checked: `empty`, `absolute`, `control-character`, `backslash`, `colon`,
`url-character`, `empty-segment`, `dot-segment`, `dot-dot-segment`.
Bytes come from the textures in `assets/` or from text in the case; the
folder adds no binary file. The Rust reference runs every section
(`rust/tests/asset_addressing.rs`).

## Authoring outcomes

`authoring/cases.json`: batches an author sends to an authority over a base world, and what must come back — names bound to ids in every marked field, merged patches carried whole, refusals with a reason per op, warnings on the receipt. Any ingest can run it; see `authoring/README.md`.
The `ext-cast` cases, after the `ext-about` ones, are that extension's
authoring cases ([spec/extensions/cast.md](../spec/extensions/cast.md),
"Intake"): they spawn, modify, replace and clear the block, carry it on a
creation's part and in an override patch, and refuse, at a JSON pointer
and with an earlier op of the batch leaving nothing, a key the page does
not name, a missing `to` or `kind`, a value of the wrong type, an
unlisted `prominence`, a relationship to the entity itself and any `to`
inside a creation's part or an override patch; one commits a delete that
leaves a `to` dangling and checks the receipt's warning; and the receipt's
warnings are pinned whole, through the suite's `warnings` member, for the
two warnings of the page's "Intake" — a relationship an edit writes to an
entity number that no entity holds, and a batch that makes an entity,
relates another to it and deletes it again — each once, outside a `Batch`
and inside one, beside a control that warns of nothing.

## The string forms

`grammar/cases.json`: strings that must and must not match each entry
rule of the ABNF in [spec/grammar.md](../spec/grammar.md) — asset paths,
digests, hash-named files, entry ids, extension names, H3 cells — each
with its reason. `js/test/grammar.test.mjs` runs the page's grammar
itself over them, over the asset suite's syntax cases and over every real
string of each form in `conformance/`, `examples/` and the registry; the
Rust and Python references run the forms they decide. See
`grammar/README.md`.
