# The Open World Format specification

**Status: draft 0.3.** This specification describes `.world` packages at
manifest schema version 3, package format 2 (head-first). The normative definitions are:

1. [`schema/world.schema.json`](../schema/world.schema.json) — the world
   document's data model, machine-readable. Where prose and schema
   disagree, the schema wins and the prose gets fixed.
2. The [conformance worlds](../conformance/) — behavior is specified by
   what these render to. An implementation claiming a profile renders its
   worlds.
3. These documents — the rules the schema cannot express (identity,
   folding, versioning, must-ignore).

## Reading order

New to the format? [The world document at a glance](skeleton.md) shows
the whole document on one page, a commented skeleton generated from the
schema.

1. [The world document](world.md) — L0: what a world *is*.
2. [The package](package.md) — L2/L3: the folder, assets by hash,
   metadata, integrity.
3. [The session log](session.md) — L1: the ops that build a world and
   the history around them.
4. [The state document](state.md) — L0: where the game is.
5. [Profiles and extensions](profiles.md) — what an implementation must,
   may and must-ignore.
6. [Versioning policy](versioning.md) — the compatibility contract.
7. [Security and Privacy](security.md) — parsing robustness and user data.
8. [The string forms](grammar.md) — a restatement, not a definition:
   the string syntaxes the pages above state, as one ABNF, with cases
   in `conformance/grammar/`.

## The one invariant

> **State at any tip is a pure fold of the path from base to tip.**

```
fold(base, path from base to tip) == state at tip
```

Everything the format offers is a consequence: rendering (read
`manifest.json`, the fold at the tip of `main`, already written down),
editing (send edit ops to the one authority), multiplayer (one authority
orders the ops), undo (append inverses), save games (base + a player's
log), replays (fold with a clock, or walk the keyframes), mods (patches
against a pinned base revision), forking (base + log prefix).

The fold is total — its state is a whole manifest, and every field is
reachable by an edit — so the head can always be written down, and an
agent working from outside the app can change anything a person can.

## What this format is not

Not a game engine, not a physics solver, not a renderer, not glTF's job
(meshes are glTF leaves), not a content-management system. The spec
describes what a world *is*; what an engine *does* with it stays the
engine's.

## Open items (before 1.0)

**Next, in order:**

1. ~~Merges that agree~~ — **done** (2026-10-09): the merge rules are
   exact in [the session log](session.md) ("The merge rules, exactly"),
   and `conformance/merge/` pins them in all five references.
2. ~~Cameras and shots~~ — **done** (2026-10-09):
   [`ext-cinematography`](extensions/cinematography.md) 0.2 is
   experimental: cameras as entities with a filmback and a lens, shots
   as ordered setups on the clock, outcome assertions in three
   references, and the JS renderer's letterboxed shot view.
3. ~~A schema marker on entity-reference fields~~ — **done**
   (2026-10-09): `x-entity-ref` marks the reference fields in the
   schema, [`schema/entity-refs.json`](../schema/entity-refs.json) is
   the generated list, and name binding, merge rewriting and ingestion
   validation in all five references read it (each embeds a copy and
   drift-tests it against the canonical file).
4. ~~Aim and focus by entity~~ — **done** (2026-10-11):
   [`ext-cinematography`](extensions/cinematography.md) 0.3 adds
   `aim_entity` and `focus_entity` as marked references — the generated
   list now carries extension schemas' markers, so the five references
   bind, rewrite and validate them like `parent` — with origins
   composed through parents, `centred` and `focus` assertions, a Swift
   reference (the fourth), and every authority committing ids for the
   deeper references, as the log always promised.
5. ~~A globe producer's export~~ — **done** (2026-10-20), three generic
   additions from one brief: the `Prism` shape with its geometry stated
   in prose ([the world document](world.md), "The geometry of the
   shapes"; `conformance/prism.json`), experimental until LocalGPT's
   Bevy renderer and the worldwalk viewers built it from the table
   beside the JS one, and a core shape since (2026-10-25);
   [`ext-h3`](extensions/h3.md), a geo frame extension carrying an
   entity's H3 cell and integer transform beside the derived core
   transform, proposed with a schema, a conformance world with outcome
   assertions and two references; and the export contract —
   `author.source` (`hand`, `library`, `ai`), day-coarse time, no prompt
   by default ([the session log](session.md) "The entry", [the
   package](package.md) "Exports from other systems"). RFCs:
   [`rfcs/ext-h3.md`](rfcs/ext-h3.md),
   [`rfcs/history-exports.md`](rfcs/history-exports.md).
6. ~~Entity-local actor and camera tracks~~ — **done** (2026-11-25):
   [`ext-cinematography`](extensions/cinematography.md) 0.4 adds one timed
   translation/rotation/scale track per entity, strict authoring and pure
   time-addressed `pose`, `origin` and `view` outcomes. The Rust reference
   implements and passes the new suite; the other bindings retain their 0.3
   camera/shot evaluators and validate known tracks at strict authoring
   without advertising 0.4 sampling. RFC:
   [`rfcs/ext-cinematography-track.md`](rfcs/ext-cinematography-track.md).

**Deferred until a producer needs them:** collision-free ids, an `id` and
`parent` on every entry, and timed input samples (a breaking bundle, for git
merges and gameplay replay); a semantic merge driver for git; a runtime that
re-runs triggers over recorded input (semantic replay); a side count on
`Cylinder` and `Cone` — when the producer behind `Prism` ships `sides` on
its cylinders and cones, decide whether `sides` becomes a parameter of
those shapes rather than more shapes, so the prism is not a one-off.

- The geometry of every shape is now stated in prose ([the world
  document](world.md), "The geometry of the shapes") and pinned by
  [`conformance/geometry/shapes.json`](../conformance/geometry/shapes.json): exact
  bounds, the box, and landmark vertices, run by the JS renderer and
  the Rust reference in CI. The table settled three disagreements
  between shipping renderers — the torus plane, the wedge's facing, the
  icosahedron's orientation — in favour of the majority each time.

- **Pivots, phases and the swing** (2026-11-06): `spin` and `pulse` act
  about a pivot and start at a phase, and `swing` is a pendulum — a
  wheel about its base, a block that breathes on the ground, a sign
  that hangs from its top ([the world document](world.md), "Behavior
  and triggers"; [rfcs/pivots-and-swing.md](rfcs/pivots-and-swing.md));
  the Rust reference carries a behavior kind it does not know instead
  of refusing the world. A colour's alpha below 1 with no `alpha_mode`
  draws blended ("Conventions"), pinned by `conformance/materials.json`
  — the two shipping renderers had read it two ways. The RFC is
  accepted (2026-11-22), LocalGPT's Bevy renderer and worldwalk 0.5.0
  drawing the pivots and the swing beside the reference three.js
  viewer.
- **Asset content addressing** (2026-12-03), proposed: asset references
  are file paths relative to `assets/` (`<sha256>.<ext>`; a reference
  that starts with `assets/` is reported), with one rule for the digest,
  a hash-named file's name, its place, how a reference is recognised as
  hash-named, the path rules and their order, what a reader reports and
  an authority refuses, and one list of the fields that name a file ([the
  package](package.md), "Assets";
  [rfcs/asset-content-addressing.md](rfcs/asset-content-addressing.md)).
  `conformance/asset-addressing/cases.json` pins them, and the Rust
  reference runs it; the JS, Python, Swift and Kotlin references still
  have to.
- **Motion behaviors in closed form** (proposed, 2026-12-03): `orbit`,
  `look_at`, `path_follow` and `bounce` as exact functions of folded
  time — which part of the pose each replaces, the frame its numbers
  live in, where it stands at t = 0 and every degenerate case — with
  the JS reference renderer and the Swift package as the baseline and
  the schema winning where it speaks ([the world document](world.md),
  "The motion behaviors"; [rfcs/motion-behaviors.md](rfcs/motion-behaviors.md)).
  Poses at stated times pin it, in
  [`conformance/outcomes/behaviors.json`](../conformance/outcomes/behaviors.json)
  and, for a new world of harder cases,
  [`conformance/outcomes/motion.json`](../conformance/outcomes/motion.json),
  with the cameras' −Z, proposed for ext-cinematography 0.5, in
  [`conformance/outcomes/cinematography-motion.json`](../conformance/outcomes/cinematography-motion.json);
  the JS reference renderer and the Swift package pass them all. The
  maintainer decided its thirteen open points on 2026-12-03, each as
  recommended, the orbit's tilt tipping the plane among them; it stays
  proposed until its implementers sign off.
- **A camera turns with its parents** (proposed, 2026-12-04): an
  ext-cinematography camera that no aim overrides looks down its −Z
  composed through its parents' rotations, as its origin is already
  composed through them, so a camera on a turned rig or crane looks
  where the rig points it; a parent's scale never turns, skews or
  mirrors the view ([extensions/cinematography.md](extensions/cinematography.md);
  [rfcs/camera-parents.md](rfcs/camera-parents.md)). It joins the
  cameras' −Z in the proposed 0.5, one version step for both, and
  [`conformance/outcomes/cinematography-parents.json`](../conformance/outcomes/cinematography-parents.json)
  and [`conformance/outcomes/cinematography-parents-tracks.json`](../conformance/outcomes/cinematography-parents-tracks.json)
  pin it; the Rust, JS, Python and Swift references pass the static
  pair, and Rust, the only track evaluator, the timed one. The
  maintainer decided it on 2026-12-04. The page and its cases merge
  marked proposed, as the motion behaviors' did; the version step to
  0.5 waits for the two implementers' sign-offs, the JS reference's and
  a renderer's.
- The state document is now pinned with its own
  [`schema/state.schema.json`](../schema/state.schema.json); it joins
  `world.schema.json` in the generated core.
- The **extension registry** holds five experimental extensions,
  [`ext-physics`](extensions/physics.md),
  [`ext-cinematography`](extensions/cinematography.md),
  [`ext-about`](extensions/about.md), which carries a plain-text
  description on an entity and on a creation definition and the world's
  setting on `meta`
  ([`rfcs/descriptions-and-setting.md`](rfcs/descriptions-and-setting.md),
  its decisions taken on 2026-12-04),
  [`ext-atmosphere`](extensions/atmosphere.md), which holds the sky, an
  hour that can move, a sun on a directional light that follows it, and
  values by hour ([`rfcs/environment-state.md`](rfcs/environment-state.md),
  the decisions of its version 0.1 taken on 2026-12-05), and
  [`ext-crowd`](extensions/crowd.md), which stands for many people on an
  entity of its own — a head count, an activity, and an area or a route
  the members fill
  ([`rfcs/character-records.md`](rfcs/character-records.md), its
  decisions taken on 2026-12-11); and eight proposed ones:
  [`ext-strict-determinism`](extensions/strict-determinism.md),
  [`ext-visibility`](extensions/visibility.md),
  [`ext-provenance`](extensions/provenance.md),
  [`ext-h3`](extensions/h3.md), [`ext-game`](extensions/game.md), which
  makes a board or tick game a log of moves under named rule sets
  ([`rfcs/ext-game.md`](rfcs/ext-game.md)),
  [`ext-npc`](extensions/npc.md), which marks an entity as a non-player
  character and holds its walk and its dialogue
  ([`rfcs/ext-npc.md`](rfcs/ext-npc.md), its decisions taken on
  2026-12-04), [`ext-cast`](extensions/cast.md), which holds an
  entity's role, prominence, traits and relationships to other entities
  ([`rfcs/character-records.md`](rfcs/character-records.md), its
  decisions taken on 2026-12-11), and
  [`ext-generator`](extensions/generator.md), which records the run that
  made a part of the world and lets it be run again with people's edits
  kept ([`rfcs/ext-generator.md`](rfcs/ext-generator.md)). A proposed extension reserves its
  name; it becomes experimental with a reference implementation and
  conformance cases, and leaves experimental when a producer ships a
  package using it.
- Branching histories are specified and implemented in the reference
  fold ([rfcs/branching-histories.md](rfcs/branching-histories.md));
  [`examples/speedrun-fork`](../examples/speedrun-fork/) is the first
  package to write them (a challenge chain: two runs, one fork each).
  No app writes branches yet, and the viewer has no branch rail.
- More prose around replay determinism as implementers arrive.
- **Live authoring** is accepted ([rfcs/live-authoring.md](rfcs/live-authoring.md))
  and normative in [the package](package.md) and [the session log](session.md):
  agents outside the app submit ops to one authority, `manifest.json` is
  the head, `ModifyWorld` makes the fold total, and git may carry the
  history. Still open: a semantic merge driver for git, and the Authoring
  profile in the Python, Swift and Kotlin references (they read
  everything it writes).
- **The string forms** (2026-12-11), proposed: the strings with a syntax
  of their own restated as one ABNF ([the string forms](grammar.md)),
  with accept and reject cases in `conformance/grammar/` that the JS
  tests run through the grammar itself, and the Rust and Python
  references through their own functions; five writer rules proposed
  where the pages were silent and every reference already agreed
  (extension names and versions, the integrity hashes, computed entry
  ids, the form of a state key), and the open questions recorded
  ([rfcs/string-forms.md](rfcs/string-forms.md)).
