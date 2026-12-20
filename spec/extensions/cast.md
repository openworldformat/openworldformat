# The cast extension (`ext-cast`), version 0.1

**Status: proposed.** This page reserves the name and states the shape;
[`schema/extensions/ext-cast.schema.json`](../../schema/extensions/ext-cast.schema.json)
pins the fields. No reference reads the block strictly yet: the five
admit the name, carry the block through the fold, bind a relationship's
`to` on an entity written by name at intake (refusing a name no entity
holds) and rewrite it at a merge, through the generated list of reference fields
("References and merges"), and nothing more. The extension becomes
experimental with the round-trip test, the 0.1 authoring cases and the
merge case that rewrites a `to` passing in the five references
("Conformance"), and leaves experimental when two implementers sign off
and a producer ships a package using it
([CONTRIBUTING](../../CONTRIBUTING.md), [the registry](registry.json)).
The RFC is [`rfcs/character-records.md`](../rfcs/character-records.md).

This page states the RFC's decisions for version 0.1 (decisions 3, 4, 5,
16, 17, 18 and 23, with 1, 1b, 2 and 6 where they reach it), taken on
2026-12-11, and what follows from them; the RFC keeps the alternatives
that were turned down, with their costs, as the record. The day
schedule the RFC also decides enters with version 0.2 (decision 1b), and
this page states none of it.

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
replaces the block whole, as `ext-npc` and `ext-about` do; a merge
rewrites the block's marked references; the records are in
`manifest.json` and in the log like any entity field (decision 3).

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
  warning. A `to` naming a deleted entity is skipped by readers and
  warned on by an implementing authority ("Intake").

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
the block — role, prominence, traits — is admitted there. Until an
authority implements that refusal, a `to` there is carried as it was
written, a name included: today's references bind no `to` inside a part
or an override patch.

## Intake

An implementing authority MUST refuse a `SpawnEntity`, a `ModifyEntity`
or a `ModifyWorld` (whose creations carry parts) that leaves an
`ext-cast` block — on an entity, on a creation's part, or in an override
patch in an entity's or a part's `instance_of.overrides` — holding: a
key this page does not name (`schedule` among them: it is version
0.2's); a required field missing or `null` (a relationship's `to` or
`kind`); a value of the wrong type; a `prominence` it does not list; a
relationship whose `to` is the entity itself; a `to` inside a creation's
part or an override patch (decision 18). Each refusal carries a JSON
pointer and refuses the whole batch.

It warns on the receipt, and commits: a `to` that a batch's
`DeleteEntity` left dangling (on that batch); long text, as for a
budget.

An authority that does not implement the extension admits the
registered name and carries the block unchanged
([profiles](../profiles.md), "Extensions"), as the five references do
today, binding a `to` on an entity as they bind every marked field.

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

None exists yet. The extension is metadata: it changes nothing a
renderer draws, so its conformance is a round-trip test
([profiles](../profiles.md)). To become experimental it needs, passing
in the five references:

- **The round trip**: a world whose entities carry the block, folded
  back to itself by every reference.
- **Authoring cases** in `conformance/authoring/cases.json` that spawn,
  modify, replace and clear the block, and refuse a misspelt key, a
  self-relationship and a `to` inside a creation's part.
- **A merge case** in `conformance/merge/` that rewrites a `to` through
  a colliding id.

## Reference implementations

None yet. The five references admit the name in strict mode and carry
the block through the fold; on an entity they bind a `to`
written by name at intake, refusing a name no entity holds, and rewrite
it at a merge, through the generated list, as they do every marked
field. None reads the block strictly: none refuses a key this page does
not name, a missing `to` or `kind`, an unlisted `prominence`, a
self-relationship or a `to` inside a creation's part or an override
patch, and none warns on a `to` that a delete left dangling. A `to`
inside a creation's part or an override patch is carried as written, a
name included.

## What is not here

- **Anything that needs a model.** Writing a persona, inventing a line
  of chatter, deciding what a character does next: a producer may use
  any tool to write the record, and the record is all a reader reads.
- **Wants, fears and secrets as fields** (decision 5); relationships
  that change in play (decision 17).
- **References inside creation parts** (decision 18), until expansion
  remaps them.
- **The day schedule**, version 0.2's (decision 1b).
