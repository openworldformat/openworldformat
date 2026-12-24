# openworldformat (crates.io)

The Open World Format's Rust reference: the world document (types and
edits), the session fold (log, branches, state), and the `ext-physics`
and `ext-cinematography` extensions' executable halves — one serde-only
crate, no Bevy, no async, no sockets. The same code that implemented
the format in LocalGPT since its origin, extracted into the format's
own home.

```bash
cargo add openworldformat        # or, from this checkout:
cargo add --path rust openworldformat
```

```rust
use openworldformat::{WorldManifest, build_history, decode_log, fold_log, fold_path};

// A head-first package: manifest.json is the world now…
let world: WorldManifest = serde_json::from_str(&manifest_text)?;
// …and the log folds over snapshots/base.json back to it. A torn last
// line is skipped and counted; an earlier one that doesn't parse refuses.
let base: WorldManifest = serde_json::from_str(&base_text)?;
let entries = decode_log(&log_text)?.entries;

let doc = fold_log(&base.as_base()?, &entries)?;      // the world at head
let history = build_history(&entries)?;                // tips, children, paths
let (doc, path) = fold_path(&base.as_base()?, &entries, Some("e3"))?; // or at any tip
let same = doc.to_manifest();                          // a whole manifest again
```

`openworldformat::state::fold_state` folds the game state over
`state.json` (save games are base + declaration + a player's log);
`openworldformat::physics` carries the extension's deterministic
reference solver, trajectory write/fold, and the conformance outcome
runner; `openworldformat::cinematography` carries the
`ext-cinematography` extension's crop math, view and projection, entity
origins through parents, aim and focus by entity (`view_in`,
`aim_point_of`, `focus_distance_of`), shot list, and outcome runner. At
extension 0.4 it also carries typed entity-local tracks, strict pointer
errors, pure `f64` sampling (`track_of`, `transform_at`, `sample_world_at`)
and timed pose/origin/view, framing and focus outcomes;
`openworldformat::ext_h3` carries the `ext-h3` geo frame extension's
unit table, quantisation, block readers, the tangent-plane derivation
of the core transform (`local_position`, `derive_transform`) and its
outcome runner; `openworldformat::asset` and `openworldformat::asset_refs`
carry the package's asset rules — the safe-path check, how a hash-named
file is named and recognised, a reference with or without its file's
digest, and the one list of fields that name a file, walked over raw
JSON or the typed manifest; `openworldformat::contents` lists a world's
entities by group, count and size, for a tool that shows what is in a
world; the `schema` feature generates `world.schema.json`.

## Unreleased: `ext-cast`'s implementing authority, experimental

`authoring::ingest` now implements `ext-cast` (spec/extensions/cast.md,
"Intake"), which moves to experimental with the same check in the JS,
Python, Swift and Kotlin references. It adds no type and no public item,
and changes neither the schema nor any fold; nothing a renderer draws
changes. The new module is `ext_cast`, private, as `ext_about` is.

- **Refused**: an op that leaves an `ext-cast` block — on a
  `SpawnEntity`'s entity, a `ModifyEntity`'s patch, a `ModifyWorld`
  creation's part, or an override patch in any of their `instance_of` —
  holding a key the page does not name (`schedule` among them), a `to`
  or a `kind` missing or `null`, a value of the wrong type (a `null`
  `role` or `note` included), a `prominence` other than `lead`,
  `supporting` or `background`, or a block that is not an object. Each
  refusal names its pointer, relative to the entity or patch the op
  carries (`/ext-cast/rol: unknown ext-cast field`,
  `/ext-cast/relationships/0/to: to is required`). Where one op holds
  faults in several places, the one named is the one every reference
  names: an entity's or a patch's `ext-about` (with its override
  patches) before its `ext-cast`, and a `ModifyWorld` patch place by
  place — `meta`, then each creation's definition and each of its parts
  in turn, a part's `ext-about` before its `ext-cast`. Before, the block
  was carried as sent, whatever it held.
- **Refused**: any `to` inside a creation's part or an override patch
  (`no to inside a creation's part or an override patch`), an id as
  well as a name: a part's ids are the creation's own. Before, it was
  carried as written, a name included.
- **Refused**: a relationship whose `to`, once bound, is the entity's
  own id — by id, by its own name in a spawn, by the name the same patch
  or an earlier op of the batch gave it (`a relationship to the entity
  itself`). Before, it committed, bound to the entity's own id.
- **Warned**: a batch whose `DeleteEntity` (with the descendants it
  takes) removes an entity that a remaining entity's relationship names
  commits, and its warnings say `Entity '<holder>' has an ext-cast
  relationship to entity <id>, which this batch deleted`, on that batch
  only: the warning compares the world before the batch with the world
  it leaves, so a later batch does not repeat it. An entity the batch
  made and deleted again counts as deleted: a batch that makes one,
  relates another entity to it and deletes it warns of the relationship
  left over. Before, nothing was said.
- **Warned**: an edit that writes a relationship to an entity number that
  no entity holds commits, and the receipt says once `Entity '<holder>'
  has an ext-cast relationship to entity <id>, which is not in the
  world`, as the core's receipt says of a `look_at` target written that
  way. It is read on the world the batch leaves — a later op of the batch
  that gives the number an entity leaves nothing to say — and on the
  batch whose edit wrote it only, so a later batch does not repeat it.
  Each relationship warns once, whichever of the two it is. Before, it
  committed silently. No length limit is set on the text.
- **Kept**: a `null` block clears it and a patch replaces it whole; a
  world that already holds a block the check would refuse still loads,
  and an edit that does not carry the block leaves it; a `to` by name
  still binds at intake and a name no entity holds is still refused; a
  merge still rewrites a `to`; a block on `meta`, on a creation
  definition or on the environment is carried unread, as before.
- **Tests**: `tests/cast_authority.rs` and the module's unit tests;
  `conformance/authoring/cases.json` gains the extension's authoring
  cases and a `warnings` member — the receipt's warnings, exactly — which
  pins each of the two warnings to one, beside a control that warns of
  nothing; `conformance/extension-keys.json` gives a creation's part and
  an entity a block, and `conformance/merge/cases/ext-cast-refs.json`
  rewrites a `to` through a colliding id.

## 0.7.0: `meta` and creation definitions keep their extension keys; `ext-about`; `contents`; four authoring fixes; an unaimed camera turns with its parents

A minor release (2026-12-21), breaking for a consumer that builds
`WorldMeta` or `CreationDef` field by field: two public types gain a
field, `extra`, so a struct literal that names every field no longer
compiles. Add `extra: Default::default()`. A breaking change to the
binding takes a minor bump (spec/versioning.md, rule 6), so this ships
as 0.7.0. World schema version 3 and package format 2 stay; the
generated schema gains the two maps, and no fold changes its list of
core fields. This is the first step of
spec/rfcs/descriptions-and-setting.md's landing condition, before
`ext-about`.

- **`WorldMeta::extra`** holds every `ext-*` key on `meta` but
  `ext-provenance`, which stays the typed field and is never held or
  written twice. Before, the typed read dropped such a key: a `meta`
  holding `ext-game` round-tripped to its name alone, though the strict
  read admitted it. Serde is hand-written, like `EnvironmentDef`'s. The
  map holds only `ext-*` keys, so a key that is neither a field nor
  `ext-*` is still dropped on read.
- **`CreationDef::extra`** holds every `ext-*` key on a creation
  definition, the same way. No reference has a strict key list for a
  creation, and none is added: any `ext-*` key rides along.
- **`ModifyWorld`** reads its `meta` and `creations` through the same
  types, so the fold carries the keys. `authoring::ingest` commits a
  registered `ext-*` key on `meta`, where it refused one before ("is not
  a field of the format"); a `null` in the patch clears it by the merge.
  It still refuses an unregistered `ext-*` key on `meta`, now by an
  explicit registry check, and a key that is neither a field nor `ext-*`,
  as before. This is what the JS, Python, Swift and Kotlin authorities
  already do.
- **Regenerated**: `world.schema.json` gains an `extra` property on
  `WorldMeta` and on `CreationDef`, the form the entity's and the
  environment's maps already take; the shipped copies in the js, python,
  swift and kotlin packages are refreshed to match.
- **Tests**: `conformance/extension-keys.json` (a `meta` and a creation
  each carrying an `ext-*` key) folds back to itself in all five
  references. `tests/conformance.rs` now also checks every scene field of
  each world's file against the fold, since a typed-against-typed
  comparison cannot see a key the read drops. `conformance/authoring/cases.json`
  sets, replaces and clears a key on `meta`, sets and clears one on a
  creation, and refuses an unregistered and an unknown key on `meta`.

Then the extension itself, `ext-about` (spec/extensions/about.md,
experimental): a plain-text description on an entity and on a creation
definition, and the world's setting on `meta`. It adds no type and no
public item, and changes neither the schema nor any fold.

- **Registered**: `strict::REGISTERED_EXTENSIONS` lists `ext-about`.
- **Strict authoring**: `authoring::ingest` refuses an op that leaves an
  `ext-about` block holding a key the page does not name for where it
  sits — any key but `description` on an entity, an entity patch, an
  instance's override patch, a creation definition or a creation's part;
  any key but `era`, `region`, `genre`, `tone`, `naming` and `notes` on
  `meta` — as `<pointer>: unknown ext-about field`, the pointer relative
  to the entity or patch the op carries (`/ext-about/descripton`,
  `/instance_of/overrides/0/patch/ext-about/descripton`,
  `/meta/ext-about/tonne`, `/creations/0/ext-about/descripton`,
  `/creations/0/parts/0/ext-about/descripton`), the form an
  `ext-cinematography` track's unknown field takes. Values are
  carried unchecked. A creation still has no key list of its own.
- **Tests**: `conformance/extension-keys.json` now gives `meta`, the
  creation, its part and an entity an `ext-about` block (the creation's
  replaces its `ext-provenance` block), and
  `conformance/authoring/cases.json` spawns, replaces (an empty block
  included: a patch replaces the block, never merges into it) and clears
  an entity's block, sets, merges and clears the setting on `meta`,
  carries a creation's and a part's block, and refuses a misspelt key on
  an entity, on `meta`, on a creation, on a part and in an override
  patch: the extension's round-trip test, run by all five references.

`strict::REGISTERED_EXTENSIONS` also lists `ext-atmosphere`
(spec/extensions/atmosphere.md, experimental), so strict reads admit the
name and carry its blocks; nothing in the crate evaluates them.
It lists `ext-crowd` (spec/extensions/crowd.md, experimental) the same way.
It lists `ext-cast` (spec/extensions/cast.md, proposed) the same way.

Then `openworldformat::contents`, a read-only helper for a tool that lists
a world's contents: its entities grouped by creation (`instance_of`, else
`creation_id`), else model file, else shape kind, else light, sound or
nothing, each group counted, with the group's own size. It is a tool
convention, not format behaviour, and is additive: one new module and no
change to any type, fold, schema or other package.

- **API**: `group_entities(entities, creations)` returns `Group`s (key,
  label, `declared`, size, members in id order), most members first, then
  by label; `group_key` gives one entity's `GroupKey`, whose `as_str` is
  its machine name (`creation`, `mesh`, `shape`, `light`, `audio`,
  `nothing`). `Size` holds the exact smallest and largest full extents
  per axis, and prints them to the centimetre (`1–3 × 2 × 0.5 m`). The
  types stay under the module, not at the crate root. `GroupKey`, `Group`
  and `Member` are `#[non_exhaustive]`.
- **Conventions** (the module docs say each): a size is the object's own,
  never its transform's: for a shape the box the format states for it,
  which `Shape::local_aabb_half` gives (conservative where the exact
  extent is smaller: a tetrahedron, an icosahedron and most prisms), for a
  creation its definition's `bbox_half`; a creation's box of zeros shows
  no size; a model file's
  `node` is ignored for grouping, and its group has no size; the entities
  are listed as given, so expanded parts join their creation's group only
  when the caller has run `expand_instances`.
- **Size text**: an axis whose two ends print the same prints one value
  (`1`, not `1–1`); a length that is not zero but would print `0` prints
  `<0.01` (or `>-0.01`), while an exact zero, such as a plane's height,
  still prints `0`; a negative length keeps its sign. No input panics,
  NaN and infinity included.
- **Tests**: unit tests in the module, and `tests/contents_corpus.rs`
  over the shipped worlds (the top-level `conformance/*.json`, and every
  file under `examples/` with a top-level `entities` list), as given and
  after `expand_instances`: each entity lands in the group its key names,
  groups and members come in order, `declared` and the sizes match their
  members, and every size prints.

Then four fixes to authoring. `merge_patch` and `authoring::ingest`
now follow RFC 7396 at every depth (spec/session.md, "Authoring", step
2). An object merged into a
value that is not one — a member the current value lacks, or no current
value at all — merges into an empty object, so its `null` members are
stripped at every depth; arrays are still replaced whole. Before, such a
member was copied whole with its nulls, and ingest skipped the merge
where the entity or world held no such field (a `SetEnvironment` over a
world with no environment, say), so a nested `null` under an untyped
part — an extension block on the environment — reached the committed op
and the document. A `null` at the top of a merge-patch field still
removes that field, an entity's extension block is still replaced whole,
and the fold is unchanged: committed ops already carry merged whole
values. No signature changes; the world schema and the generated schema
are unchanged.

`authoring::ingest` now takes the inner ops of a `Batch` the way it takes
the ops of the sent batch (spec/session.md, "Authoring"): each against a
trial that already holds the `Batch`'s earlier inner ops, at any depth of
nesting. Before, every inner op was bound and merged against the world
as it was before the `Batch`, so a patch merged into a stale value and
the committed op undid an earlier inner op's change (a move, then a
scale, kept only the scale). Names were bound the same way: a name a
spawn earlier in the `Batch` gave did bind in a later inner op, but a
name a rename gave did not, and a name an earlier inner op took away (by
a rename or a delete) still bound. A deeper reference — a behavior's
target — now binds once its own inner op has applied. So some batches
the crate committed before are now refused, as the same ops sent one
after another always were: one that addresses an entity by the name an
earlier inner op renamed it from, and one whose inner op gives a
behavior a target that a later inner op spawns. The reasons a refusal
gives change too. Before, intake bound every inner op and then read the
whole `Batch` strictly, so a bind failure anywhere in it was reported
first, and one reason listed every unknown field in the `Batch`. Now a
member of the `Batch` body the format lacks is reported before any inner
op is taken, and the first inner op that fails ends the `Batch`: its
reason is the one reported. A refusal still refuses the whole batch, and
the fold is unchanged.

`authoring::ingest` now binds a name to the entity that holds it when
the op is taken (spec/session.md, "Authoring", step 1), in the batch and
inside a `Batch` alike. Before, a name the batch had spawned kept naming
the spawned entity for the rest of the batch, even after a rename or a
delete had taken the name away. A batch that spawned `post`, renamed it
`pole` and then moved `post` committed and moved the pole; it is now
refused (`no entity is named "post"`), as the same ops on an entity of
the world are. Where a rename had given the name to another entity, the
later op went to the spawned one and now goes to the one that holds the
name: of spawn `post`, rename it `pole`, rename `lamp` to `post`, delete
`post`, the pole was deleted and the lamp kept, and now the lamp is
deleted. A name the batch spawned and deleted was refused with `doesn't
apply: no entity <id>`, the id the spawn got, and now with `no entity is
named "post"`; once a rename has given it to another entity, the batch
commits on that entity. A refused spawn no longer leaves its name bound
for the batch's later ops. One refused because its id is taken left the
name on that id, so a later op by the name went to the entity holding
the id and listed no reason (spawn `post` with id 1, then move `post`:
one reason before, two now); one refused because its name is held left
the name on an id never made, so a later op by the name was refused
with `doesn't apply: no entity <id>`, and now binds to the entity
holding the name and lists none. A spawn inside a refused `Batch` left
its name the same way. `Ingested::spawned` and the id a spawn gets are
unchanged; no signature changes.

`authoring::ingest` now refuses an edit that puts a key the format does
not have on an entity, with a JSON pointer to it, as the JS, Python,
Swift and Kotlin authorities do: an unregistered `ext-*` name
(`ext-crowds`, a slip for `ext-crowd`) or a key that is no extension
name (`colour`) on a `SpawnEntity`'s entity (`/SpawnEntity/entity/ext-crowds
is not a field of the format`) or on a `ModifyEntity`'s patch
(`/ModifyEntity/patch/ext-crowds is not a field of the format`). The
ground is the spec's: "a key the format would drop is a refusal with a
JSON pointer to it" (spec/profiles.md, "Strict Mode for Authoring") and
"an `ext-*` key the registry does not name is a typo, not an experiment"
(spec/profiles.md, "Extensions"). Inside a `Batch`, this crate's pointer
runs from the `Batch` (`/Batch/ops/0/ModifyEntity/patch/ext-crowds`), as
for every other unknown key there; the other four name the inner op
alone. Where one object carries several such keys, each is named, and
the order of the names is not the same in every reference. Of these four
placements, the crate committed three before and kept the key; a patch
key that is no extension name, with a value, it already refused:
`WorldEntity` keeps every unknown key in its `extra` map and
`EntityPatch` every `ext-*` one, so the strict read, which names what
the typed read dropped, never saw them. Set to `null`, such a key — on
a patch or on a new entity, an unregistered `ext-*` name or one that is
no extension name — is refused now too, as by the other four; before,
the crate committed it: a patch `{"colour": null}` as an empty patch,
the key gone, and on an entity that held `colour` the same empty patch,
the key left; a new entity carrying `{"colour": null}` or
`{"ext-crowds": null}`, holding the null; a patch `{"ext-crowds": null}`,
the null kept; and `{"ext-crowds": null}` on an entity that already held
`ext-crowds` (a world loaded with it) removing the key. So a patch could
clear an unregistered `ext-*` key before and cannot now; a registered
one is still cleared by a `null`. Only the intake changes: a reader
still ignores what it does not understand, so a saved world that holds
such a key on an entity loads, keeps the key and writes it back. No
reference has this check on a creation's part or on an instance's
override patch: a part's keys are kept by all five, and an override
patch's `ext-*` keys too, while a key in an override patch that is no
extension name is kept by the other four and refused by this crate, as
before, since its patch type holds only `ext-*` keys beside its fields.
The fold, the schema and the generated schema are unchanged.

`cinematography::view_in` now turns an unaimed camera's −Z, +X and +Y
by its own rotation and then each parent's, scale left out, as proposed
for `ext-cinematography` 0.5 (spec/rfcs/camera-parents.md), so a camera
on a turned rig, or on a tracked rig in a manifest from
`sample_world_at`, turns with it; `view_of`, which has no world, stays
local. Before, `view_in` looked down the camera's local −Z, its frame
carried by the entity's own rotation, whatever its parents' rotations.

## 0.6.1: `ext-npc` in strict mode

A patch release (2026-12-11): no API, type or field changes, and world
schema version 3 and package format 2 are unchanged.

- **`ext-npc` is a registered extension**: `REGISTERED_EXTENSIONS` now
  lists it, so a world that uses `ext-npc` no longer fails strict
  validation as an unregistered extension. The extension itself is
  specified in spec/extensions/npc.md; this crate carries no NPC types.
- **Docs**: the motion behaviors' field descriptions (`Orbit`, `LookAt`,
  `PathFollow`, `Bounce` and `PathMode`) now state the decided
  behavior, and `schema/world.schema.json` is regenerated from them —
  descriptions only, the same types and fields.

## 0.6.0: asset content addressing

A minor bump for one behaviour change: `authoring::ingest` now refuses
an op that sends an unsafe, prefixed or malformed asset reference
(below), and a breaking change to the binding takes a minor bump
(spec/versioning.md, rule 6). Otherwise the API only adds: no signature
changes, and world schema version 3, package format 2 and the generated
schema are unchanged. The spec's asset rules (spec/package.md, "Assets")
are proposed; this is the reference that implements them.

- **Asset references are file paths relative to `assets/`**: the file at
  `assets/<sha256>.<ext>` is referenced as `<sha256>.<ext>`. The crate
  does no I/O: the host reads the bytes, or already holds their digest,
  and keeps size limits, missing files and when to write a stored copy.
- **`hash::Sha256`** — a streaming SHA-256 (`new`, `update`, `finalize`,
  `finalize_hex`). `sha256` and `sha256_hex` keep their signatures and
  now run on it, reading their input in place instead of copying it.
- **Names and paths**: `content_address(name)` is the digest a
  hash-named reference promises (64 lowercase hex before the first `.`,
  no `/`; anything else is a readable name, `None`);
  `stored_name(digest, source_path)` names a stored copy (the last
  extension of the source's name — the text after its last `/` or `\` —
  ASCII-lowercased when it is ASCII letters and digits, else the bare
  digest, so every stored name is a safe path); `check_asset_path(path)` applies
  the nine path rules in the spec's order, naming the first broken as a
  `PathRule`; `is_digest`; `normalize_digest(claim)` strips a `sha256:`
  prefix and lowercases a claimed digest, the normalisation an authority
  may apply.
- **Checks**: `check_reference(path, sha256)` without the file — the path
  rules, the `assets/` prefix (`AssetError::Prefixed`), the recorded
  `sha256`'s form, and a hash-named path agreeing with it
  (`AssetError::NameDisagrees`); `check_stored(name, digest)` and
  `check_stored_bytes(name, bytes)`; `check_asset(path, sha256, digest)`
  and `MeshAssetRef::check(digest)` with the bytes' digest — the forms,
  then the name, then the recorded `sha256`. One error type,
  `AssetError`, whose `outcome()` is its name in the cases file;
  `is_corrupt()` is the spec's "corrupt" (the name or the record against
  the bytes). Every error is reported and none is a hard error on open.
  `AssetError`, `PathRule` and `AssetKind` are `#[non_exhaustive]`.
- **`ASSET_REFS`** — the one table of fields that name a file, the asset
  twin of `ENTITY_REFS`: the mesh path (with its `sha256`), the four
  material textures, an entity's audio file, an ambience layer's file and
  the soundtrack. `walk_manifest_assets` and `walk_op_assets` walk raw
  JSON — a whole manifest, or one edit op reading only the fields that
  op carries, `Batch` recursively — handing each reference over in place
  to read, check or rewrite (`AssetRefMut::set_path`, `set_sha256`,
  `check`; `sha256()` reports a non-string record as not a digest). Their
  callbacks return `Result`, and the first error stops the walk.
  `asset_refs(&manifest)` walks the typed manifest. Both cover placed
  entities, creation parts, instance override patches, ambience and the
  soundtrack, and give the same JSON pointer for each reference. A typed
  op goes through `walk_op_assets` by `serde_json::to_value`.
- **Stricter ingest**: `authoring::ingest` walks the asset references
  each op itself sends — on the raw op, before the merge — and refuses
  one that breaks a path rule, is prefixed with `assets/`, records a
  `sha256` that is no digest (reported at `…/mesh_asset/sha256`), or
  whose hash-named path disagrees with it; a claimed `sha256:`-prefixed
  or upper-case digest is normalised first and committed bare. A batch
  that sent such a reference committed under 0.5.3 and is refused now,
  an undo that sends one back included. References the document already
  holds are not checked, so a world with a legacy prefixed texture or
  soundtrack still takes edits that do not send them; sending the
  corrected path fixes one. `RemoveAudioEmitter`'s carried `audio` is
  exempt.
- **Fixed**: `MeshAssetRef::matches_digest`'s doc no longer says the
  crate cannot hash; its case-insensitive behavior is unchanged.
- **Tests**: `tests/asset_addressing.rs` runs every section of
  `conformance/asset-addressing/cases.json` (paths, naming, recognition,
  references, digests, normalisation, walks compared as multisets, and
  the ingest cases), and
  walks every conformance world and example package through the table and
  the path rules, with the number of references each holds.

## 0.5.3: entity-local cinematography tracks

Additive: existing camera/shot APIs, world schema version 3 and package format
2 are unchanged.

- **`ext-cinematography` 0.4** adds one parent-local timed TRS track per
  entity, with strict track/key validation, whole-batch authoring refusal and
  pure `f64` time-addressed world sampling. `track_of`, `transform_at` and
  `sample_world_at` expose the track-only API; timed outcomes cover local
  pose, composed origins, camera view, framing and focus with `1e-6` default
  tolerance for the new numeric assertions.
- **The sampled world still runs existing behaviors afterward** and preserves
  visibility, components, references and opaque extension data. Clip,
  interpolation, easing and hold/base/loop semantics follow the normative
  extension contract; no wall clock, frame index or previous result enters
  evaluation.
- **Rust is the reference track evaluator.** JS, Python, Swift and Kotlin
  validate known tracks at strict authoring but do not advertise track
  evaluators. The generated extension schema and its shipped copies include
  the 0.4 vocabulary, and the new conformance world pins the outcomes.

The extension schema now has a generator beside the core one:

```bash
cargo run --example cinematography-schema --features schema \
  > ../schema/extensions/ext-cinematography.schema.json
```

## 0.5.2: a clean strict-docs build, and the wording the generated schema carries

Nothing a consumer calls changes: no API, no schema semantics, schema
version 3 untouched. For a consumer that pins the generated
`world.schema.json`, two behavior descriptions gained code-span
backticks.

- **Fixed**: the strict rustdoc build is clean — unescaped `[x,y,z]`
  brackets in the behavior docs, and links to private items made plain
  code spans instead.
- **Regenerated**: `world.schema.json` rebuilt from those docs
  (schemars embeds them as descriptions); the shipped copies in the
  js, python, swift and kotlin packages refreshed to match, drift
  tests green.
- `cargo fmt` applied across the crate.

## 0.5.1: the log as a reader takes it, and its history as a tree

Additive: nothing a 0.5.0 consumer calls changes.

- **`decode_log(text)`** reads a whole `ops.jsonl` the way spec/package.md
  ("Integrity and tolerance") says a reader must — the rule the Kotlin
  and Swift loaders already apply: blank lines skipped, a torn last line
  skipped and counted (`DecodedLog::torn_line`), and any earlier line
  that doesn't parse refused as a `CorruptLine`: its line number, why,
  and the entries above it, which a reader can still show and an
  authority must not append after. Readers that split the text by hand
  skipped a bad line anywhere and folded around it.
- **`build_history(entries)` → `History`**: every entry's identity (`id`,
  else `line-<n>`) and parent (its own, else the entry before it, else
  the base), its children, the tips, and `path_to` any entry — the JS and
  Kotlin `buildHistory`. `fold_path` walks it, so a tip the history
  reports is a tip the fold reaches; `HistoryError` names a duplicate id,
  an unknown parent or a missing entry, in the words `fold_path` already
  used.
- **Fixed**: an entry naming itself as its parent sent `fold_path` round
  that link forever. It is an unknown parent now, as in the JS and Kotlin
  references.

## 0.5.0: pivots, the swing, and the behaviors a reader does not know

Breaking for a consumer that matches `BehaviorDef` exhaustively or
spells out `Spin` and `Pulse`: two variants and four fields are new —
the compile error is the point, a renderer must decide what it draws
for a swing and how it turns a thing about a pivot. The crate's `0.x`
minor bump, as for 0.4.0.

- **`Spin` and `Pulse` gain `phase` and `pivot`** (spec/world.md
  "Behavior and triggers"): degrees added at time zero, and the local
  point — metres in the shape's own frame, before scale — the entity
  turns or scales about, the origin by default. A wheel is a spin about
  its base; a thing that breathes on the ground is a pulse about its
  base. Both fields write nothing at their defaults, so a world written
  before them reads and writes back byte for byte.

- **`BehaviorDef::Swing { axis, amplitude, frequency, phase, pivot }`**:
  a pendulum — `amplitude × sin(2π × frequency × t + phase)` degrees
  about `axis` through `pivot`. A hanging sign, a bell, a seat.

- **`BehaviorDef::Other(Value)`**: a behavior kind this version does not
  know reads as `Other`, folds through untouched, writes back as it
  came, and never runs — the must-ignore rule applied to behaviors,
  where an unknown tag used to refuse the whole manifest. `kind()` says
  `"unknown"`; the schema does not list it. A consumer matching the
  enum adds an arm for it.

- **`MaterialDef::alpha_mode`'s rule, stated**: absent, a colour's
  alpha below 1 draws blended and 1 draws opaque. The field is the same;
  the schema's description now says what every renderer must do.

## 0.4.0: a globe producer's brief, and the geometry table

Breaking for a consumer that matches `Shape` exhaustively or spells out
`Author`: the new variant and the new field — the compile error is the
point, a renderer must decide what it draws for a prism. The spec draft
stays 0.3; the crate's minor is its own binding-compatibility line
(spec/versioning.md, rule 6).

- **The geometry of every shape** is stated in spec/world.md and pinned
  by `conformance/geometry/shapes.json`; `tests/geometry.rs` checks that
  `local_aabb_half` is the fixture's box for every kind.

- **`Shape::Prism { sides, radius, height }`** (spec/world.md "The
  geometry of the shapes"): `sides` 3..=8, `radius` the circumradius;
  `estimate_triangles` counts `4·sides − 4`, `local_aabb_half` is the
  inscribing cylinder's box. The schema gained the variant; no schema
  version bump (an additive shape a reader may ignore). Released as
  experimental; a core shape since other renderers drew it.
- **`Author.source`** — `hand`, `library` or `ai` (`AUTHOR_SOURCES`),
  optional, part of the entry's identity; `Author::known_source` reads
  an unknown label as none. `Author::named` builds a plain author.
- **`ext_h3`** — see above; `EXT_H3_KEY`, `ExtH3Frame`, `ExtH3Placement`
  and `LatLng` are re-exported at the root.
- **`timestamp_ms`** is documented as precision-free: a writer may
  coarsen it to the day.

## The 0.3 surface (draft 0.3: head-first, live authoring)

- **The fold is total.** `WorldDoc` carries every manifest field —
  version, meta, soundtrack, creations, ambience, a `next_entity_id` that
  never goes down — and `to_manifest` writes them all back.
- **`EditOp::ModifyWorld { patch: Box<WorldPatch> }`** reaches meta,
  environment, camera, avatar, tours, soundtrack, ambience and creations
  (absent unchanged, `null` clears); its inverse restores them. A first
  `SetEnvironment`/`SetCamera` now inverts to a clearing `ModifyWorld`.
- **`authoring::ingest(&doc, &batch)`** — the Authoring profile: names to
  ids, ids for spawns, partial struct patches merged (`merge_patch`, RFC
  7396), strict reading, whole-batch refusal with a reason per op.
- **`manifest_text` / `manifest_text_of`** — the canonical text an
  authority writes, byte-identical to the JS `manifestText`.
- **`OpLogEntry.message`** (optional) — part of the entry's identity.
- **Head-first packages**: `PACKAGE_FORMAT_VERSION` is 2,
  `BASE_SNAPSHOT` is `snapshots/base.json`; `MergeRecord` reads the
  spec's `{"merge": {"branch": …}}` (it read `{"branch": …}` before).

## The 0.2 surface (draft 0.2 compliance)

The draft-0.2 tightening, as this crate reads it:

- `manifest.version` is **required** — a world that doesn't say which
  schema it speaks is refused, not defaulted.
- Entity ids cap at `MAX_ENTITY_ID` (2^53 − 1): `alloc_entity_id`
  returns `Result`, and the fold refuses ids past the ceiling, so
  worlds this crate generates never overflow a JSON-safe reader.
- The v2 multi-file manifest fields (`layout_file`, `region_files`,
  `behavior_files`, `audio_files`, `avatar_file`) are gone from the
  type, as they already were from the schema.
- LLM lineage lives under `meta["ext-provenance"]`
  (`ext_provenance::ExtProvenance`) — the `ext-provenance` extension,
  not core `WorldMeta` fields.
- **Names bind at ingestion**: `WorldDoc::apply_entry` (which
  `fold_log` uses) resolves `Orbit.center`/`LookAt.target` name
  references against the fold-so-far, and `WorldManifest::as_base`
  resolves a base manifest against itself — never at fold time.
- `oplog::canonical_json` + `oplog::compute_entry_id`: the canonical
  serializer (no whitespace, sorted keys) and the `sha256:` entry
  identity computed over it, identical across the five references for
  integer-valued JSON.
- `EditOp::compute_inverse(&doc)`: the undo rule in full — a delete's
  inverse is a batch of spawns holding a deep copy of the deleted tree.
- `session::merge_branch`: fork merging that reallocates ids allocated
  concurrently on the main line and rewrites every reference to them
  before appending.
- `package::snapshot_filename` (`snapshots/entry-<id>.json`, falling
  back to `rev-<N>.json`) and `package::compact_plan` (base_revision →
  head; the host performs the file moves).
- `strict::{parse_manifest_strict, decode_line_strict}`: must-ignore's
  off switch for authoring tools — unknown fields, legacy lineage keys
  and unregistered extensions are refusals, with the extension
  registry embedded as `REGISTERED_EXTENSIONS`.

## Provenance and the plan

Extracted from LocalGPT's `world-types`, `world-sync` and
`world-physics` — not rewritten: in one language, two hand-written type
layers would only be drift risk. LocalGPT remains the app-side consumer
with its own copies until it's quiet enough to flip them to re-export
shims over this crate; until then, **both sides generate the same
`world.schema.json`**, and the snapshot test in each repository fails
when they disagree. The schema's `generation_tool` default is a pinned
literal for the same reason: a published schema must not churn with a
generating crate's version.

Two cross-implementation fixes landed with the extraction, applied on
both sides: entries may omit `author` (the spec's own example logs do;
the JS fold always read them), and the folded schema is
version-independent.

## Test

```bash
cargo test                      # unit + conformance + examples + extension outcomes
cargo test --features schema    # + the schema snapshot (both generators agree)
```

CI runs both, alongside the `js` and `python` jobs — three references,
one set of worlds and outcome assertions.

Apache-2.0.
