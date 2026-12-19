# RFC: A description on an entity, and the world's setting as data

**Status:** proposed (2026-12-04), its decisions taken on 2026-12-04;
landed as the experimental extension `ext-about`, version 0.1. The normative
text is [`spec/extensions/about.md`](../extensions/about.md); this note
states the problem, the alternatives and the cost, per
[CONTRIBUTING](../../CONTRIBUTING.md). The maintainer decided all nine
points under "The alternatives (decisions)" on 2026-12-04: eight as
recommended, and decision 4 — a description on a whole creation — now,
as an `ext-about` key, where the draft had recommended deferring it. The
follow-up question under decision 4 was decided the same day: the first
schema pull request gives both `meta` and creation definitions their
`extra` map. The alternatives and their costs stay below as the record,
and nothing is left open. Both steps of the landing condition below are
done: `meta` and creation definitions carry `ext-*` keys in every
reference, and the extension is in the registry as experimental with
its page, a validator in each of the five references and its round-trip
test. It leaves experimental when two implementers sign off and a
producer ships a package using it.

In short: one extension, `ext-about`, carries a plain-text description
on an entity and on a creation definition, and the world's setting —
era, region, genre, tone, naming and notes — on `meta`. Before it lands,
`meta` and creation definitions get an `extra` map for extension keys,
both in one schema pull request of their own. A strict authority
refuses a key inside the block that the page does not name, and tools
SHOULD warn that the text travels with the package.

## The problem

A world is read by more than renderers. An inspector shows what a
selected thing is; a viewer captions it; an author — a person, or an
agent working through the Authoring profile ([profiles](../profiles.md))
— reads the world before it adds to it. Two questions such a reader
asks have no home in the document.

- **What is this entity, and what is it for?** An entity has a unique,
  human-readable `name` ([the world document](../world.md), "Identity:
  every entity has an id and a name"), and authors address it by that
  name, so it stays short. It is not the place for a paragraph: "The
  lantern the ferryman lights at dusk; the quest in the north tower
  needs it lit" has nowhere to go, so a producer that knows it loses it
  at export, and an agent that edits the world later has to guess from
  geometry.
- **What kind of world is this?** Before an author adds a building, a
  character or a sign, it wants the world's setting — when and where it
  is, its genre and tone, how things in it are named — so that the new
  thing fits. Today that lives, if anywhere, in a person's head or in
  prose outside the document.

Both are written by a producer and read by people and agents. Neither
changes what a conforming renderer draws. `name` stays what it is —
the short, unique, human-readable name, which the proposed
`ext-npc` draft also shows as a character's name — and the
description is the longer prose beside it. A separate display label
is not proposed here.

## What exists today

| Where it lives | On | Why it is not the home |
|---|---|---|
| `meta.description` | the world | One string for the whole world: its summary, not its rules of style. It stays the world's summary. |
| `TourDef.description`, `TourWaypoint.description` | a tour, a stop | Narrative for a tour; the reference renderer shows a waypoint's text as a caption. It describes a viewpoint, not an entity. |
| a trigger's `show_text` action | an entity | The one per-entity prose in core, but it is a message shown when an event fires, not what the entity is; an entity without that trigger has none, and one with several has several. |
| `name` | an entity, a creation | The short unique name authors address by (above). |
| `meta.tags` | the world | Free-form tags for gallery filtering: a bag of words, no "era" against "tone". |
| `meta.style_ref` | the world | The name of a style a producer applied — a pointer into that producer's memory, not text a reader can use. |
| `ext-provenance`'s `biome` and `semantic_category` | `meta`; the page also allows an entity | Generation lineage: hints a generator used, a record of how the world was made. A setting is what the world is now, for the next author, and must not be tied to a model's lineage. The [provenance](../extensions/provenance.md) page says both that a tool may attach the block to "a world or entity" and that it "lives on `meta`"; its privacy rule covers `prompt` only; it calls itself experimental while the registry lists it as proposed. |
| `CreationDef.semantic_category` | a creation | One value from a fixed list (or a custom string) for search and classification: a category, not a description. |
| `AGENTS.md` | the package (a file) | A convention for agents, outside the fold ([the package](../package.md), "The live folder"): not per entity, not reachable by an edit op, not in the history, and a viewer that reads only `manifest.json` never sees it. |

Three facts about the references decide what the alternatives cost:

- **An entity patch carries a fixed list of core fields, and any
  `ext-*` key.** Each reference's `ModifyEntity` applies `name`,
  `parent` and a fixed list of components, then every `ext-*` key; any
  other key is dropped by the fold. The list is not the same as the
  strict entity keys: `chunk` and `creation_id` are admitted by every
  strict list and missing from the JS, Python, Swift and Kotlin fold
  lists. So an entity description is either a key in that list or an
  `ext-*` key.
- **The head is checked against the fold.** `manifest.json` is the fold
  of the base and the log ([the package](../package.md), "Head-first");
  a session reader MAY check it; an exporter MUST ("The fold must
  hold"); the conformance suite holds every example package to it; and
  "every field a manifest holds is carried through the fold" ([the
  session log](../session.md), "The fold is total").
- **`meta` has no room for extensions in the typed Rust reference.**
  Entities and the environment keep `ext-*` keys in an `extra` map;
  `WorldMeta` carries exactly one extension, `ext-provenance`, as a
  typed field. The Rust strict read admits a registered `ext-*` key on
  `meta` and the typed parse then drops it — a `meta` holding
  `ext-game` round-trips to its name alone — and the Rust fold drops it
  from a `ModifyWorld` patch, while the Rust authority refuses such a
  patch ("is not a field of the format"). The JS, Python, Swift and
  Kotlin references keep the key. The JS and Python folds drop an
  `ext-*` key at the manifest's top level, and the Rust manifest type
  has no room for one.

## Core semantics or metadata

Metadata. A description and a setting change nothing a conforming
renderer draws, so the rule against core semantics in a must-ignore
channel ([CONTRIBUTING](../../CONTRIBUTING.md)) does not force either
into core, and the rule that a change to what renderers draw needs
conformance cases does not apply. What does need pinning is that the
fields survive the fold and strict authoring. For an extension,
[profiles](../profiles.md) says how: "a metadata-only extension
substitutes a round-trip test in a reference for cases".

## The alternatives (decisions)

The maintainer decided all nine on 2026-12-04. Each decision lists the
options that were weighed, then what was decided and what was turned
down. Eight follow the draft's recommendation; decision 4 does not, and
its text is revised to the decision.

1. **Where the entity description lives.**
   - (a) *An optional core field,* `description` on `WorldEntity` and
     its patch. It touches the Rust types (`WorldEntity`, its
     hand-written serde, `EntityPatch`), the generated schema and its
     four shipped copies, the strict entity key lists and the
     `ModifyEntity` field lists of all five references, and the Rust
     crate's minor version (these are exhaustive public structs built
     by struct literal; versioning rule 6). A viewer ignores it. But
     every fold shipped today drops it from a `ModifyEntity` patch, and
     a package does not say it may hold one: the schema version is one
     integer, with no minor number to carry "additive". So an older
     session reader's fold no longer equals the package's
     `manifest.json`, an older exporter fails "The fold must hold", and
     an older binding that rewrites the package persists the loss —
     the Python reference's `compact`, today, folds such a log and
     writes a base without the description, after which the package's
     base and log no longer fold to its own head for any reader. That
     is the silent loss versioning rule 2 exists to prevent ("old
     readers refuse rather than lie"). It would also be the first core
     key added to the entity patch since the folds were written: every
     field in the `ModifyEntity` lists has been there since the
     reference fold's first version ("feat: the repository — spec,
     schema, conformance, reference fold, site", 2026-09-29), and later
     additions sat inside `behaviors`, which the fold replaces
     whole. Shipping the five references together shrinks the problem;
     vendored copies and published package versions keep it.
   - (b) *An extension key* on the entity, in its `extra`. No type,
     schema or fold change: every fold shipped today already carries
     `ext-*` keys in a patch, sets them and clears them on `null`, so
     no binding diverges; and the package declares the extension in
     `package.json`'s `extensions` ([the package](../package.md),
     "Exports from other systems"), a signal a reader without it can
     warn on, as Safe Mode does for extensions it lacks. It costs a
     registry entry, a page, and the five registered-extension lists
     and their tests.
   - (c) *A staged core field.* The key lands first in all five fold
     lists and in released bindings, accepted by folds and refused by
     strict authorities; producers may write it only after a stated
     release. It narrows (a)'s window and keeps its cost for every
     binding not updated by then, and it needs a release horizon the
     format has never set.
   - (d) *An extension key now, with a stated path to core:* (b), and
     the page says when the field would move — once producers write it
     and the folds have long carried a core `description` key.
   - **Decided (2026-12-04): (d),** an extension key now, with a stated
     path to core. Nobody writes or reads the field yet ("Who uses it"),
     which is what the extension ladder is for, and (b) is the only home
     with no fold divergence in any binding shipped today. (a) and (c)
     are turned down for the costs above.

2. **One extension for both halves, or two.**
   - (a) One extension carrying the entity's description on an entity
     and the setting on `meta`, as [`ext-game`](../extensions/game.md)
     rides on both: one registry entry, one page, one name in
     `package.json`.
   - (b) Two extensions, each versioned on its own.
   - **Decided (2026-12-04): (a),** one extension for both. The two are
     read by the same readers for the same reason; if the description
     later moves to core, the setting stays behind in the same block.
     (b) is turned down: two registry entries and two pages for one
     purpose.

3. **The extension's name.** "Setting" is already the spec's word for
   configuration ([the world document](../world.md), "Scene-wide
   settings"; the session log's inverses speak of "the setting they
   replace"), so `ext-setting` would read as configuration. Options:
   `ext-about`, `ext-lore`, `ext-brief`. `ext-notes` would clash with
   the block's own `notes` field.
   - **Decided (2026-12-04): `ext-about`** — "about this entity",
     "about this world". `ext-lore` is turned down because it fits a
     setting but not a lantern, `ext-brief` because it reads as a
     length, and `ext-setting` and `ext-notes` for the clashes above. On
     an entity: `"ext-about": {"description": "…"}`; on `meta`:
     `"ext-about": {"era": "…", "tone": "…"}`, with no `description` key
     there, since `meta.description` exists.

4. **A description on a creation.** `CreationDef` is a serde derive with
   no `extra` map, so a typed Rust read drops an unknown key on any
   read, the base document included (a creation with `description`
   round-trips without it). No reference strict-checks a creation's
   keys: the JS authority commits a `ModifyWorld` whose creation
   carries `description`, and JS strict `parseManifest` accepts it.
   A creation's parts are entities, so decision 1 already reaches every
   part; an expanded instance part shows its part's description, and an
   override patch — the same patch an entity takes — may replace it.
   - (a) Defer.
   - (b) An `extra` map on `CreationDef` in the same change as `meta`'s
     (decision 5), so an `ext-*` key fits there too.
   - (c) A core field: the Rust derive change, the schema and its
     copies, and a new strict creation key list in five references,
     with the same older-reader loss as 1(a) on every typed Rust read.
   - (d) An `ext-about` key on the creation definition, beside its
     `name` and `semantic_category`.
   - **Decided (2026-12-04): (d), now.** The draft had recommended (a),
     deferring until a writer of whole-creation descriptions exists; the
     maintainer chose to describe a creation now, in the same extension
     as the entity, so (a) is turned down. (b) is not an alternative to
     (d) but the room (d) needs in the Rust reference (below). (c) is
     turned down with 1(a), for the same older-reader loss.

   What a reader must keep: a creation definition's `ext-about` block,
   like any `ext-*` key on it, through a read of the document, the fold
   and a `ModifyWorld` that replaces `creations`; a reader that does not
   know the extension carries the block unchanged. The block holds one
   key, `description`. It describes the creation as a whole: an
   expanded instance part shows its part's description, an override
   patch may replace that, and the instance entity has its own.

   The cost is room on the creation. The Rust reference's `CreationDef`
   has no `extra` map, so it drops the block on any typed read, the base
   document included, as it drops an `ext-*` key on `meta`; it needs the
   same map, generated into the schema and its four copies. The JS,
   Python, Swift and Kotlin references keep every key on a creation
   today ("Reference packages"). No reference has a strict key list for
   a creation, so strict parsing admits any key there — a misspelt
   `ext-abuot` included — and the decision 8 validator must reach
   `creations[]` to check inside the block.

   **When the creation's map lands.** The decision on 2026-12-04
   approved the `meta` change on its own, so this was asked separately:
   should the first schema pull request — the one that gives `meta` its
   `extra` map (decision 5) — also give creation definitions theirs?
   - **Decided (2026-12-04): yes, in the same pull request as `meta`'s
     map.** Both are the same change to a derived Rust struct and to the
     generated schema, and both are needed before `ext-about` can land.
     A pull request of its own for the creation's map is turned down:
     it would mean two schema changes and two crate minor bumps instead
     of one.

5. **Where the setting lives.**
   - (a) *Typed optional fields on `meta`,* as a core `setting` object:
     `WorldMeta`, the schema and its copies, the five strict `meta`
     lists, and inner-key checks; a vocabulary nobody has used yet,
     put into core.
   - (b) *An `extra` map on `meta`, and the setting in the extension's
     block on `meta`.* The map is not a Rust-only change: the schema is
     generated from the Rust types, and the existing maps appear in it
     as a literal `extra` property, so it changes the schema and its
     four copies (a data-model change under CONTRIBUTING) and takes a
     Rust crate minor bump. Its merit stands on its own: it closes the
     gap above, where the Rust reference admits a registered `ext-*`
     key on `meta` and then drops it, against "The fold is total".
   - (c) *The environment's `extra`.* Room exists today, but the
     environment is background, ambient light and fog, `SetEnvironment`
     replaces it whole, and a world may have none.
   - (d) *`AGENTS.md` prose.* Costs nothing and is not data (the table
     above).
   - (e) *The manifest's top level.* The JS and Python folds drop a
     top-level `ext-*` key, and the Rust manifest type has no room
     for one.
   - **Decided (2026-12-04): (b),** with the `meta` map landed first,
     before `ext-about`, as its own schema pull request with a
     conformance world whose `meta` carries an `ext-*` key. (a) is turned
     down for putting an unused vocabulary into core, (c) because a
     setting is not part of how the world is lit, (d) because prose
     outside the fold is not data, and (e) because no fold carries it.

6. **The setting's fields.** All optional, all free text: `era` (when:
   "late bronze age", "near future"), `region` (where, real or
   invented), `genre`, `tone`, `naming` (how new people, places and
   things are named: language, pattern, examples), and `notes`
   (guidance an author should respect that the others do not hold). The
   world's summary stays `meta.description`, so `notes` is guidance,
   not a second summary; its look stays `style_ref` and the
   environment.
   - (a) Free text throughout, `naming` included.
   - (b) Closed vocabularies for `genre` and `tone`, or a structured
     `naming` (a language code, a pattern).
   - **Decided (2026-12-04): (a),** all six optional and free text.
     (b) is turned down: a closed list or a naming grammar would be
     argued over before anyone uses it, and the readers are people and
     language models.

7. **The form of the text.**
   - (a) Plain text, one language, no language tag — as the `ext-npc`
     draft fixes its dialogue text, deferring text in more than one
     language.
   - (b) Markdown, or a language tag per text.
   - **Decided (2026-12-04): (a),** plain text in one language. (b) is
     turned down for now: more than one language waits until a producer
     needs it.

8. **What a strict authority checks inside the block.** Under an
   extension no reference validates inside the block unless the
   extension adds a validator, so `{"tonne": "grim"}` would pass every
   strict authority — the silent typo Strict Mode exists to catch
   ([profiles](../profiles.md)).
   - (a) Carry only.
   - (b) Refuse a key the page does not name, with a JSON pointer, as
     `ext-cinematography` does for its track; carry every value.
   - (c) (b), and a length limit in the format.
   - **Decided (2026-12-04): (b),** a strict authority refuses a key
     inside `ext-about` that the page does not name. (a) is turned down
     because it lets the silent typo through; (c) because size limits
     stay an authority's policy, reported as warnings, as for budgets
     ([the session log](../session.md), "Authoring").

9. **Privacy.** Free text can carry personal details — a real person's
   name in a description, a home address as a `region` — and travels
   with every copy of the package. The
   [provenance](../extensions/provenance.md) page says tools "MUST
   warn the user or scrub the `prompt` field before publishing", and
   makes scrubbing the default for an exporter only; [Security and
   Privacy](../security.md) says the prompt "may inadvertently leak
   personal text".
   - (a) No rule.
   - (b) Tools that publish a package SHOULD warn that descriptions and
     settings travel with it.
   - (c) An exporter leaves them out by default. A description set by
     an op lives in the log as well as the head, and an export's
     `manifest.json` MUST equal the fold of its log, so leaving it out
     means rewriting every entry that carried it. A rule keyed on "text
     a person typed" cannot be applied: nothing records where a text
     came from. And the fields exist to travel with the package.
   - **Decided (2026-12-04): (b),** tools SHOULD warn that descriptions
     and settings travel with the package. (a) is turned down because
     the text can carry personal details; (c) for the costs above.

## Who uses it

Nobody in this repository yet. Writers would be producers that know what
they place, exporters from other systems ([the package](../package.md),
"Exports from other systems"), and authoring agents writing a
description with each entity or creation they add. Readers would be an
inspector or a caption in a viewer, and authoring agents reading the setting
before a batch. The references would carry and strict-check the block;
none would show it — the reference renderer shows waypoint captions and
`show_text`, nothing that describes an entity. The `ext-npc` draft has
no field for who a character is, so an entity's description would
become that place, and its dialogue text carries the same personal-text
risk as decision 9.

## Reference packages

What each package does with a creation definition today, and what each
changes for the decisions:

- **Creations today.** JS and Python keep a creation as the object they
  read: every key survives a read, the fold and a `ModifyWorld`, and
  neither strict-checks a creation's keys — strict parsing and `ingest`
  accept a creation carrying an unregistered `ext-*` key or a bare
  `description`. Swift and Kotlin keep `creations` in the manifest's
  untouched remainder and replace it whole on `ModifyWorld`; their
  strict lists cover the manifest, `meta` and entities only. Rust reads
  `creations` into the derived `CreationDef`, which drops every key it
  does not name, `ext-*` included: its strict parse admits a creation
  carrying `ext-about`, the typed read and the fold drop it, and its
  authority refuses a `ModifyWorld` that carries it ("is not a field of
  the format").
- **Rust:** an `extra` map on `WorldMeta` with hand-written serde like
  `EnvironmentDef`'s, read the same way by the `ModifyWorld` patch, so
  the authority commits a registered `ext-*` key on `meta` instead of
  refusing it; the same map on `CreationDef`, in the same pull request
  (decision 4); regenerate `schema/world.schema.json`; a crate minor
  bump.
- **All five references:** add the extension to the registered list
  and the tests that pin its count, and a validator for the block's
  keys (decision 8) on entities, entity patches, `meta` and
  `creations[]`. The proposed `ext-npc`
  draft edits the same lists and tests, so whichever lands second
  rebases. The four shipped schema copies are refreshed from the new
  schema.
- **Spec:** `spec/extensions/about.md`; its entry in
  `spec/extensions/registry.json`; the registry bullet in
  `spec/README.md` and its count of proposed extensions; one sentence
  in [the world document](../world.md), "Scene-wide settings", that
  `meta` and creation definitions carry `ext-*` keys; and the decision
  9 sentence in [Security and Privacy](../security.md).
- **Tests:** a conformance world whose `meta` and a creation carry an
  `ext-*` key, which every reference must fold back to itself ("The fold
  is total" in `conformance/README.md`) — the Rust reference fails it
  today on both; and authoring cases in
  `conformance/authoring/cases.json`, run by all five references'
  `ingest`: spawn an entity with the block, modify it, clear it with
  `null`, set it on `meta` and on a creation through `ModifyWorld`, and
  refuse a misspelt inner key. Together they are the extension's
  round-trip test.

## The cost

One proposed extension (a page, a registry entry, five list entries and
five small validators that also walk `creations[]`), and an `extra` map
on `meta` and on `CreationDef` that changes the generated schema and
takes a Rust crate minor bump — once, since both land in one pull
request. No fold changes its list of core fields, so no binding
shipped today computes a different head; until the creation map lands,
the Rust reference drops a creation's `ext-about` on any read. A
creation still has no strict key list in any reference, so a misspelt
extension key on a creation passes every strict authority; adding one
is outside these decisions. Producers pay one string per entity or
creation they choose to describe; readers that do not care pay nothing.
The cost of a core field, turned down in decision 1, is under 1(a).

## Landing condition

The decisions were taken on 2026-12-04, and nothing is left open. The
`extra` maps on `meta` and on creation definitions land first, before
`ext-about`, together in one schema pull request with the regenerated
schema and the conformance world above passing in all five references.
The extension
then enters the registry as proposed with its page; it becomes
experimental with a reference implementation and the round-trip test
above. Per CONTRIBUTING, each pull request merges with two implementers'
sign-off — today, the reference fold implementation in `js/` and a
renderer. The extension leaves experimental when two implementers sign
off and a producer ships a package using it; until a second user exists,
CONTRIBUTING's refusal of "a feature with one implementer and no second
user" keeps the description out of core.
