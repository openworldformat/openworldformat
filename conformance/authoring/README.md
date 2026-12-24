# Authoring outcomes

`cases.json` is the authoring step's conformance (spec/session.md,
"Authoring"): a base world, and batches an author sends to an authority
over it, each with what must come back — whether it commits or is
refused, which names the batch spawned and the ids they got, what the
committed ops carry (names bound to ids in every marked field, merged
patches carried whole), what the world holds after, and what the receipt
warns about.

It is implementation-neutral: run each batch through your ingest and check
the predicates. `ops[].path` is a JSON pointer into the committed op as
JSON, `world[].path` one into the named entity as JSON (`absent` says the
entity must not exist); numbers compare by value. A refused batch changes
nothing, so its `world` predicates hold against the base.

`manifest[].path` is a JSON pointer into the world the batch left,
written as its manifest, for what is not an entity's: the environment,
`meta`, the camera. A runner checks it twice: against the world its
ingest returned, and against the base folded with the committed ops as
one log entry (the fold); for a refused batch, against the base.
`undo_last` holds `world` and `manifest` predicates against the world
the batch left after the inverse of its last committed op is applied to
it as a log entry, the inverse computed against the world before that
op as [spec/session.md](../../spec/session.md) defines it ("The op
kinds": every edit has a computable inverse, and undo is appending it).
`warnings` is the receipt's warnings, exactly: the list a committed
batch's receipt carries, in order, compared as text. `warnings_contain`
asks that some warning holds each of its strings; `warnings` asks that
the receipt hold these and no others, so a case can pin a warning to
once and a control to nothing.
A runner fails a case whose `expect` holds a member it does not
implement, rather than passing it unread; one whose member has the wrong
shape (a list of predicates or strings that is not an array, `spawned`
or `undo_last` not an object, a predicate without the `path` and
`equals` it needs, or a `world` predicate without `entity`); and one
carrying a member its result never reads (a refused case with `ops`,
`spawned`, `warnings`, `warnings_contain` or `undo_last`). Every runner reads a path
and equality alike: an array segment is a non-negative integer with no
sign and no leading zero, a JSON `null` at a path is a value and not a
path that leads nowhere, and an array equals only an array.

Runners: every reference's `ingest` — the Rust crate's
`rust/tests/authoring_outcomes.rs` (the normative runner, over
`openworldformat::authoring::ingest`), `js/test/authoring-outcomes.test.mjs`,
`python/tests/test_authoring_outcomes.py`,
`swift/Tests/OpenWorldFormatTests/AuthoringOutcomesTests.swift` and
`kotlin/src/jvmTest/kotlin/org/openworldformat/AuthoringOutcomesTests.kt`
— and LocalGPT's live authority
(`crates/world-agent/tests/authoring_outcomes.rs`, over a vendored copy).
The `warnings_contain` predicate is why every ingest returns `warnings`:
what validation warns about in the world the batch made (a behavior
whose target the batch deleted), in the words the Rust crate uses, so a
receipt reads the same from every reference. The `ext-cast` cases use
`warnings` to pin each of that extension's two warnings to one — a
relationship an edit writes to an entity number that no entity holds,
and one a batch's delete left dangling, an entity the batch made and
deleted again included — each beside a control that warns of nothing.
The first cases are the class a cold agent run found a live authority
getting wrong — a behavior target sent by name committed as the name, and
the package stopped verifying against its own history — which no earlier
suite could have caught, since none exercised authoring.

`ext-atmosphere.json` holds the `ext-atmosphere` authority cases (the
environment-state RFC's case 12), in this format over a base of its
own, for an authority that implements the extension: it refuses what
the page's "Intake" refuses, with a JSON pointer, and warns about
untrue at-rest copies. An authority that does not implement it admits
the registered name and commits what these refuse, so only an
implementing authority runs the file: today the JS package's
(`js/test/authoring-outcomes.test.mjs`). Case 11, the blocks' round
trip, is in `cases.json` and runs everywhere.

The `ext-cinematography.track` cases are validation-only for every strict
authority: a valid track preserves the authored base transform, every 0.4
malformed shape and semantic rule refuses at its field pointer, and one
invalid key refuses a valid sibling op without changing the base. They do
not require JS, Python, Swift or Kotlin to evaluate tracks.
