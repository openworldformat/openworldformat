# The about extension (`ext-about`), version 0.1

**Status: experimental.** Five reference implementations — Rust, JS,
Python, Swift and Kotlin — carry the block through the fold, refuse a
key this page does not name at their strict authoring intake, and run
the extension's round-trip test ("Conformance" below). The extension
leaves experimental when two implementers sign off and a producer ships
a package using it ([CONTRIBUTING](../../CONTRIBUTING.md),
[the registry](registry.json)). The RFC is
[`rfcs/descriptions-and-setting.md`](../rfcs/descriptions-and-setting.md).

This page states the decisions of the RFC, taken on 2026-12-04; the RFC
keeps the alternatives that were turned down, with their costs, as the
record.

A world is read by more than renderers. An inspector shows what a
selected thing is, a viewer captions it, and an author — a person, or an
agent working through the Authoring profile ([profiles](../profiles.md))
— reads the world before it adds to it. Two questions such a reader asks
have no home in the core: what an entity or a creation is and what it is
for, and what kind of world this is, so that a new thing fits. This
extension holds the answers as text: a description on an entity and on a
creation definition, and the world's setting on `meta`.

Everything the extension adds rides under the `ext-about` key, so the
core rule — ignore what you do not understand and never reject a package
for it — makes the block harmless to any conforming reader. Nothing in
it changes what a renderer draws. A package carrying the block lists
`ext-about` in `package.json`'s `extensions` ([the
package](../package.md), "Exports from other systems").

## What it adds

The block sits in three places, and holds different fields in each.

### On an entity

```json
{"id": 7, "name": "lantern", "parent": 3,
 "transform": {"position": [2.0, 1.2, -4.0]},
 "shape": {"Cylinder": {"radius": 0.08, "height": 0.25}},
 "ext-about": {"description": "The lantern the ferryman lights at dusk; the quest in the north tower needs it lit."}}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `description` | string | absent | what the entity is and what it is for |

The entity's `name` stays what it is: the short, unique, human-readable
name that authors address it by ([the world document](../world.md),
"Identity: every entity has an id and a name"). The description is the
longer prose beside it. It is not a display label.

The block is document state, like any entity field: it reaches
`manifest.json`, and `ModifyEntity` with `ext-about` in its patch
replaces the block whole: the patch's block is not merged into the one
the entity holds, so `{"ext-about": {}}` leaves an empty block, and a
field the patch leaves out is gone. `"ext-about": null` clears it.

### On a creation definition

```json
{"id": 1, "name": "market-stall", "bbox_half": [1.0, 1.1, 0.8],
 "parts": [ … ],
 "ext-about": {"description": "A trader's stall: an awning on four posts over a counter."}}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `description` | string | absent | what the creation is, as a whole |

The description is the creation's, not its parts'. A creation's parts
are entities, so each part MAY carry its own block as an entity does: an
expanded instance part shows its part's description, an override patch
MAY replace that, and the instance entity has its own
([the world document](../world.md), "Reuse: creations and instances").

A creation definition carries the block beside its `name` and
`semantic_category` ([the world document](../world.md), "Scene-wide
settings"). You MUST keep it through a read of the document, the fold
and a `ModifyWorld` that replaces `creations`; a reader that does not
know the extension carries it unchanged.

### On `meta`: the setting

```json
"meta": {
  "name": "saltmarsh",
  "description": "A fishing village on stilts at the edge of a tidal marsh.",
  "ext-about": {
    "era": "an age of sail, before steam",
    "region": "an invented coast of salt flats and reed beds",
    "genre": "quiet folk tale",
    "tone": "weathered, warm, a little melancholy",
    "naming": "places after birds and tides (Heronsway, Low Ebb); people by one given name and a trade (Wenna the netmender)",
    "notes": "No magic is seen, only rumoured. Buildings are timber on piles, never stone."
  }
}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `era` | string | absent | when the world is set |
| `region` | string | absent | where it is set, real or invented |
| `genre` | string | absent | its genre |
| `tone` | string | absent | its tone |
| `naming` | string | absent | how new people, places and things are named: language, pattern, examples |
| `notes` | string | absent | guidance an author should respect that the fields above do not hold |

Every field is optional and free text; there is no closed list for
`genre` or `tone`, and `naming` has no grammar. The block on `meta` has
no `description`: the world's summary stays `meta.description`, so
`notes` is guidance, not a second summary. The world's look stays
`style_ref` and the environment.

A `ModifyWorld` changes the block as it changes any field of `meta`:
the authority merges the patch into the current `meta` as a JSON Merge
Patch ([the session log](../session.md), "Authoring"), so a field the
patch leaves out keeps its value and a field set to `null` is cleared.

The setting lives on `meta` only. It does not go on the environment,
which is how the world is lit, nor at the manifest's top level.

## The text

Every value is plain text in one language, with no language tag. It is
not Markdown: a reader shows it as written. Text in more than one
language waits until a producer needs it.

## Intake

An authority that implements this extension reads the block strictly
([profiles](../profiles.md), "Strict Mode for Authoring"): it MUST
refuse a `SpawnEntity`, a `ModifyEntity` or a `ModifyWorld` (whose
creations carry parts, which are entities) that leaves an `ext-about`
block holding a key this page does not name for where the block sits:
on an entity, an entity patch, a creation definition, a creation's part
or an instance's override patch, any key but `description`; on `meta`,
any key but `era`, `region`, `genre`, `tone`, `naming` and `notes`. `{"tone": "grim"}` on an entity, or
`{"tonne": "grim"}` on `meta`, is refused. The refusal carries a JSON
pointer to the offending key and refuses the whole batch.

The authority carries every value it admits: it does not check the
values' types or lengths. A length limit is not part of the format; an
authority MAY report long text as a warning, as it reports a budget
([the session log](../session.md), "Authoring"), and never refuses a
batch for it.

The check reaches the block in every one of these places, and the
pointer names it from the entity or patch the op carries:

| Where | In | Pointer |
|---|---|---|
| the entity | `SpawnEntity`'s `entity` | `/ext-about/<key>` |
| the entity patch | `ModifyEntity`'s `patch` | `/ext-about/<key>` |
| an override patch of the entity's instance, the `k`th | either of the above, in `instance_of.overrides` | `/instance_of/overrides/<k>/patch/ext-about/<key>` |
| `meta` | `ModifyWorld`'s `patch` | `/meta/ext-about/<key>` |
| the `i`th creation definition | `ModifyWorld`'s `patch`, in `creations` | `/creations/<i>/ext-about/<key>` |
| its `j`th part, and that part's override patches | the same | `/creations/<i>/parts/<j>/ext-about/<key>`, `/creations/<i>/parts/<j>/instance_of/overrides/<k>/patch/ext-about/<key>` |

A creation definition has no key list of its own in the format: only
the inside of its `ext-about` block is checked.

An authority that does not implement the extension admits the registered
name and carries the block unchanged ([profiles](../profiles.md),
"Extensions").

## Privacy

Free text can carry personal details — a real person's name in a
description, a home address as a `region` — and it travels with every
copy of the package: a description set by an op lives in the log as
well as in `manifest.json`. A tool that publishes a package SHOULD warn
the user that the package's descriptions and setting travel with it
([Security and Privacy](../security.md)). The same warning reaches the
text of an [`ext-cast`](cast.md) block, its role, traits and
relationships, and that page states it for its own text.

## The path to core

The entity's description is an extension key, not a core field, because
nobody writes or reads it yet and no fold shipped today carries a new
core key in an entity patch. It moves to a core `description` field once
producers write it and the folds have long carried a core `description`
key. If it moves, the setting stays behind in this block.

## Conformance

The extension is metadata: it changes nothing a renderer draws, so it
substitutes a round-trip test for rendering cases ([profiles](../profiles.md)).
The test is two parts: `conformance/extension-keys.json`, a world whose
entity, creation definition, that creation's part and `meta` each carry
the block and which
every reference folds back to itself ("The fold is total" in
[`conformance/README.md`](../../conformance/README.md)); and the
`ext-about` cases in `conformance/authoring/cases.json`, run by every
reference's `ingest`, which spawn an entity with the block, modify,
replace and clear it, set it on `meta`, on a creation and on a
creation's part through `ModifyWorld`, and refuse a misspelt key inside
it on an entity, on `meta`, on a creation, on a creation's part and in
an instance's override patch.

## Reference implementations

The five references (Rust, JS, Python, Swift and Kotlin) admit the name
in strict mode, carry the block through the fold, and refuse a key this
page does not name at their authoring intake. None shows the text.

## What is not here

- **A display label** beside `name`.
- **Markdown, or text in more than one language.**
- **Closed vocabularies** for `genre` or `tone`, or a structured `naming`.
- **A length limit** in the format.
- **A key list for a creation definition.** A misspelt extension key on
  a creation, beside the block rather than in it, passes every strict
  authority.
