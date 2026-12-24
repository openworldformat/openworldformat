# The cast extension (`ext-cast`), version 0.1

**Status: experimental.**
[`schema/extensions/ext-cast.schema.json`](../../schema/extensions/ext-cast.schema.json)
pins the fields. Five reference implementations — Rust, JS, Python,
Swift and Kotlin — are implementing authorities: they carry the block
through the fold, bind a relationship's `to` written by name at intake
and rewrite it at a merge, through the generated list of reference
fields ("References and merges"), refuse at their authoring intake what
"Intake" refuses, warn on a `to` a batch's delete left dangling and on
one an edit writes to an entity number that no entity holds, and
run the round-trip test, the 0.1 authoring cases and the merge case that
rewrites a `to` ("Conformance" below). The extension leaves experimental
when two implementers sign off and a producer ships a package using it
([CONTRIBUTING](../../CONTRIBUTING.md), [the registry](registry.json)).
The RFC is [`rfcs/character-records.md`](../rfcs/character-records.md).

This page states the RFC's decisions for version 0.1 (decisions 3, 4, 5,
16, 17, 18 and 23, with 1, 1b, 2 and 6 where they reach it), taken on
2026-12-11, and what follows from them; the RFC keeps the alternatives
that were turned down, with their costs, as the record. The day
schedule the RFC also decides enters with version 0.2 (decision 1b), and
this page states none of it. Two warnings more, on a relationship
written to an entity number that no entity holds and on a batch that
makes an entity and deletes it again, were decided on 2026-12-24 and
are stated under "Intake".

A world builder that stages a village, a street or a set wants more of
the cast than a marker and a walk: what each one is in the world — a
fisherman, a guard, the ferry's owner — and how much it matters to the
piece; a handful of short traits a tool can list and filter by; and who
it knows — the sister, the man it owes money to, the rival across the
square. This extension holds those records: a role, a prominence, a list
of traits and a list of relationships to other entities.

Everything the extension adds rides under the `ext-cast` key on an
entity, so the core rule — ignore what you do not understand and never
reject a package for it — makes the block harmless to any conforming
reader. Nothing in it changes what a renderer draws.

**No model runs anywhere.** A record is data. Text is data whoever wrote
it: a persona may be written by a person or with a language model's
help, and the record holds the text either way, but nothing here asks a
reader to generate text.

**Terms.** A reader *claims* the extension when it implements this page
and says so, as a reference does in the registry's `implementations`;
an *implementing authority* is an authoring authority that claims it.

## What it adds

### The block, on any entity

```json
{"id": 12, "name": "Iwan", "transform": {"position": [0, 0, 0]},
 "shape": {"Capsule": {"radius": 0.3, "half_length": 0.6}},
 "ext-about": {"description": "Eighty-four days without a catch. Talks to the fish more than to people; wants rope and rivets before the storm."},
 "ext-npc": {"walk": {"kind": "idle"}, "follows_ground": true, "ground_offset": 0.9},
 "ext-cast": {
   "role": "lone old fisherman",
   "prominence": "supporting",
   "traits": ["few words", "stubborn"],
   "relationships": [{"to": 15, "kind": "owes money to"},
                     {"to": 19, "kind": "brother", "note": "they have not spoken in years"}]}}
```

Entities 15 and 19 are two other entities of the same world: the one the
fisherman owes money to, and its brother.

The block sits on the entity it describes (decision 3). It sits on any
entity: the text records describe a boat or a statue as well as a
fisherman, and need no [`ext-npc`](npc.md) block beside them (decision
6). `ext-cast`'s text records beside [`ext-crowd`](crowd.md) are
admitted (decision 6(c)).

| Field | Type | Default | Rule |
|---|---|---|---|
| `role` | string | absent | what the entity is in the world, a phrase |
| `prominence` | `"lead"` \| `"supporting"` \| `"background"` | absent | how much it matters to the piece |
| `traits` | list of strings | `[]` | short traits a tool lists and filters by |
| `relationships` | list of relationships | `[]` | links to other entities |

A relationship:

| Field | Type | Default | Rule |
|---|---|---|---|
| `to` | entity reference | — (required) | the other entity; bindable, marked `x-entity-ref` |
| `kind` | string | — (required) | what this entity is to it, or how it stands toward it |
| `note` | string | absent | anything more |

The block is document state: `ModifyEntity` with the key in its patch
replaces the block whole, as `ext-npc` and `ext-about` do, and a `null`
under the key in an edit clears it; a merge rewrites the block's marked
references; the records are in `manifest.json` and in the log like any
entity field (decision 3). The page puts the block on an entity, and on
a creation's part or in an override patch without a `to` ("References
inside a creation's parts"). Under the key on `meta`, on a creation
definition or on the environment sits no cast record: nothing on this
page reads it, and an authority carries it unread, as an authority that
does not implement the extension carries the block.

### A persona is `ext-about`'s

Who a character is, as prose — who they are, their history, what is on
their mind — is the entity's `description` in [`ext-about`](about.md).
No field of `ext-cast` repeats it (decision 4). The line falls here:
prose a reader of text uses is `ext-about`'s; fields a tool sorts,
filters or links by are `ext-cast`'s.

### `prominence` and `traits`

`prominence` is a closed list, `lead`, `supporting` and `background`; it
is the one field a cast tool groups by, so its values must compare
(decision 23). `traits` is a list of short strings ("few words",
"stubborn") a cast tool can list, sort and filter by; there is no field
for what is on the character's mind now, its fears or its secrets: a
want is a sentence, and sentences live in the description (decision 5).

### Relationships

Each relationship is `{to, kind, note}` in the list on the entity
(decision 16).

- **Directed.** The list on A says what A is to B, or how A stands
  toward B. A mutual one is written on both sides, and the two may
  differ ("brother" on one, "younger brother" on the other).
- **A free-text kind.** "owes money to", "sister", "rival": there is no
  closed list; the readers are people and agents.
- **A marked reference.** `to` is an entity reference, bindable by name
  at intake, marked `x-entity-ref` ("References and merges"). A
  relationship to the entity itself is refused by an implementing
  authority ("Intake"). One to any
  other entity — a character, a boat, a house — is admitted without a
  warning. One written to an entity number that no entity holds is
  admitted too, and warned of, as a `look_at` behavior whose target is
  not in the world is ("Intake"). A `to` naming a deleted entity is
  skipped by readers and warned on by an implementing authority
  ("Intake").

Relationships are document state, changed by an edit like any field
(decision 17). Nothing in play changes them, and no state namespace is
reserved for them.

### The text

`role`, `traits`, and a relationship's `kind` and `note` are plain text
in one language, as `ext-about` and `ext-npc`'s dialogue decided; a
length limit is an authority's policy, reported as a warning (decision
23).

The privacy warning of `ext-about` reaches this text too (decision 23;
[`ext-about`](about.md), "Privacy"): tools SHOULD warn that it travels
with the package. A persona, which is `ext-about`'s description, is
under `ext-about`'s own warning (decision 4).

### `schedule`, version 0.2's key

`schedule` — where a character is and what it does by the hour — is
version 0.2's key, not one of this version's (decision 1b). An
implementing authority of version 0.1 refuses a block holding it, as it
refuses any key this page does not name ("Intake"); a reader of version
0.1 carries it and ignores it, as it does any unknown key ("Values a
reader cannot read"). The step from 0.1 to 0.2 is one page: the 0.1
cases are kept and still required.

## References and merges

This page's schema marks `relationships[*].to` as `bindable`, so
[`schema/entity-refs.json`](../../schema/entity-refs.json) holds the
path `ext-cast` / `relationships` / `*` / `to`, and binding at intake,
the merge rewriting of [the session log](../session.md) ("The merge
rules, exactly") and ingestion validation reach it in every reference
that reads the list ([the world document](../world.md), "Identity"); the
reference walkers already follow `*` and paths rooted at an extension
key, so the marker needs no new walking code. A relationship on an
entity that is written by name binds to the id at intake, and the log
holds the id.

**References inside a creation's parts** (decision 18). A creation's
parts carry ids local to the creation, and expanding an instance remaps
only `parent`. A `to` inside a part, or inside an instance's override
patch, holding a part-local id would name whatever world entity holds
that id once the instance expands — a different entity in every world
the creation is placed in. So an implementing authority refuses a `to`
inside a creation's part or an override patch ("Intake"); the rest of
the block — role, prominence, traits — is admitted there. The five
references refuse it ("Reference implementations"), and none of them
binds a `to` there: the generated list holds a relationship's `to` on an
entity alone. An authority that does not implement the extension carries
a `to` there as it was written, a name included.

## Intake

An implementing authority MUST refuse a `SpawnEntity`, a `ModifyEntity`
or a `ModifyWorld` (whose creations carry parts) that leaves an
`ext-cast` block — on an entity, on a creation's part, or in an override
patch in an entity's or a part's `instance_of.overrides` — holding: a
key this page does not name (`schedule` among them: it is version
0.2's); a required field missing or `null` (a relationship's `to` or
`kind`); a value of the wrong type; a `prominence` it does not list; a
relationship whose `to` is the entity itself; a `to` inside a creation's
part or an override patch (decision 18). A block that is not an object
is a value of the wrong type, and is refused as one. Each refusal
carries a JSON pointer and refuses the whole batch.

It warns on the receipt, and commits:

- a `to` that a batch's `DeleteEntity` left dangling, on that batch. The
  entity may be one the batch made: a batch that makes an entity,
  relates another entity to it and deletes it again warns of the
  relationship left over.
- a relationship an edit writes to an entity number that no entity
  holds, as a `look_at` behavior whose target is not in the world is
  warned of: on the batch that wrote it, and once.
- long text, where the checker sets a limit.

The first two warn once per relationship, and a receipt reads their
words the same from every reference. A batch warns of a relationship
only if it wrote it or deleted the entity it named when the batch
began: one to an entity number that no entity holds, which an earlier
batch wrote, is not warned of again.

An authority that does not implement the extension admits the
registered name and carries the block unchanged
([profiles](../profiles.md), "Extensions"), binding a `to` on an entity
as it binds every marked field.

## Values a reader cannot read

A reader skips the smallest part that holds what it cannot read, carries
the whole block unchanged, and never fails the package. The rows apply
in table order.

| What it meets | What it does |
|---|---|
| `ext-cast` that is not an object | carries it; the entity is drawn as without the extension |
| an unknown key, `schedule` among them | carries it and ignores it |
| a field of the block or of a relationship whose value is `null` | reads it as absent; an element of a list is not a field, so a trait or a relationship that is `null` is one of the wrong type; a relationship whose `to` or `kind` is thereby absent is one it cannot read |
| a `role`, a `prominence` or a relationship's `note` of the wrong type | reads it as absent |
| an unknown `prominence` | reads it as absent |
| a `traits` or a `relationships` that is not a list | reads it as absent: no traits, no relationships |
| a trait that is not a string | skips that trait; the others stay |
| a relationship that is not an object, with no id as its `to` (an integer of 0 or more: a saved world holds ids, [the world document](../world.md), "Identity") or with no string `kind` (one it cannot read), or whose `to` does not resolve | skips that relationship |
| a relationship whose `to` is the entity itself | the reference does not resolve: the relationship is skipped |
| a `to` on a creation's part, or on an entity carrying `creation_id` (an expanded part) | the reference does not resolve: the relationship is skipped |

The rows on `null`, on a `role`, a `prominence` or a `note` of the wrong
type, on a `traits` or a `relationships` that is not a list, and on a
trait that is not a string are this page's own: the RFC states the rule
above the table and leaves these cases to it. The first two read such
values as [`ext-crowd`](crowd.md) reads them; the last two skip the
smallest part that holds what the reader cannot read, as that rule says.
The row on a relationship whose `to` is the entity itself is this page's
own too: the RFC states it for a schedule entry's `place` ("a `place`
that names the entity itself | the place does not resolve"), and an
implementing authority refuses such a `to` (decision 16), but the RFC
gives a reader no row for it.

## The round trip

What a producer's save cannot carry: who wrote a persona. A persona
written with a tool's help is kept as text, in `ext-about`; the record
does not say who wrote it (the entry's `author.source` does, for the op
that wrote it).

## Conformance

The extension is metadata: it changes nothing a renderer draws, so its
conformance is a round-trip test ([profiles](../profiles.md)), with the
authoring cases and a merge case, passing in the five references:

- **The round trip**: `conformance/extension-keys.json`, a world whose
  entity carries the block, with a relationship, and whose creation's
  part carries one without, folded back to itself by every reference
  ("The fold is total" in
  [`conformance/README.md`](../../conformance/README.md)).
- **Authoring cases**: the `ext-cast` cases in
  `conformance/authoring/cases.json`, run by every reference's
  `ingest`, which spawn, modify, replace and clear the block, bind a
  `to` written by name, carry the block on a creation's part and in an
  override patch, and refuse — at a JSON pointer, the batch's earlier
  ops leaving nothing — a misspelt key and `schedule`, a missing `to`
  or `kind`, a value of the wrong type, an unlisted `prominence`, a
  self-relationship by id and by name, and a `to` inside a creation's
  part or an override patch; one commits a delete that leaves a `to`
  dangling, with the receipt's warning. The receipt's warnings are
  pinned whole, through the suite's `warnings` member, for a `to` an
  edit writes to an entity number that no entity holds, and for a batch
  that makes an entity, relates another to it and deletes it again —
  each once, outside a `Batch` and inside one at every depth, beside a
  control that warns of nothing — and a fault before, after or inside
  the edits that would warn refuses the batch at the fault's pointer.
- **A merge case**: `conformance/merge/cases/ext-cast-refs.json`, which
  rewrites a `to` through a colliding id, in a spawn and in a patch.

## Reference implementations

The five references (Rust, JS, Python, Swift and Kotlin) admit the name
in strict mode, carry the block through the fold, bind a `to` written
by name at intake on an entity, refusing a name no entity holds, and
rewrite it at a merge, through the generated list, as they do every
marked field. Each is an implementing authority: its `ingest` refuses,
with a JSON pointer relative to the entity or patch the op carries, a
key this page does not name, a missing or `null` `to` or `kind`, a
value of the wrong type, an unlisted `prominence`, a block that is not
an object, a relationship whose `to`, once bound, is the entity itself,
and any `to` inside a creation's part or an override patch; and it
warns on the receipt of the batch whose `DeleteEntity` left a `to`
dangling — an entity the batch made and deleted again included — and of
the relationship its own edit wrote to an entity number that no entity
holds, each once and on that batch only. None sets a length limit on
the text, so none warns on long text. None shows the text.

## What is not here

- **Anything that needs a model.** Writing a persona, inventing a line
  of chatter, deciding what a character does next: a producer may use
  any tool to write the record, and the record is all a reader reads.
- **Wants, fears and secrets as fields** (decision 5); relationships
  that change in play (decision 17).
- **References inside creation parts** (decision 18), until expansion
  remaps them.
- **The day schedule**, version 0.2's (decision 1b).
