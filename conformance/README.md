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
| `cinematography-motion.json` | `ext-cinematography` cameras under the motion behaviors, which turn their −Z (proposed for the extension's 0.5): aiming at a moving target, on an oriented loop, straight down, and at a target on their own origin; the extension's outcomes pair with it, and a renderer without the extension draws the set |
| `extension-keys.json` | `ext-*` keys on `meta` (an `ext-game` declaration and an `ext-about` setting), on a creation definition, its part and an entity (an `ext-about` description on each): it pins that every key is carried through a read and the fold ("The fold is total", below). With the `ext-about` cases in `authoring/cases.json`, it is that extension's round-trip test |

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
without a cross-language harness.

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

## The string forms

`grammar/cases.json`: strings that must and must not match each entry
rule of the ABNF in [spec/grammar.md](../spec/grammar.md) — asset paths,
digests, hash-named files, entry ids, extension names, H3 cells — each
with its reason. `js/test/grammar.test.mjs` runs the page's grammar
itself over them, over the asset suite's syntax cases and over every real
string of each form in `conformance/`, `examples/` and the registry; the
Rust and Python references run the forms they decide. See
`grammar/README.md`.
