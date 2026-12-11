# Profiles and extensions

Cover use cases through a small mandatory core plus profiles — never
through maximalism. An implementation implements a profile; a package
declares which profiles it uses.

## Profiles

| Profile | Adds | For |
|---|---|---|
| **Viewer** (core, required of everyone) | manifest, entities, parametric shapes + mesh refs, PBR materials, punctual lights, environment, hierarchy, ids/names, versioning | any renderer, converter, gallery |
| **Player** | behaviors, triggers, ambient/emitter audio, soundtrack + modulation, avatar, tours, the state document | games, walkable documents, song worlds |
| **Session** | the ops log, revisions, authorship, snapshots, undo semantics | multiplayer, recordings, editors, save games |
| **Authoring** | an authority's ingestion of batches (names bound, ids allocated, struct patches merged as JSON Merge Patch, strict reading, assets stored, all-or-nothing), the head-first write order, the canonical text | editors, agent canvases, command-line tools — anything that changes a package |

## The must-ignore rule

An implementation ignores what it does not understand and still renders
the core: unknown profile, unknown op kind, unknown entity field,
unknown extension. **Never reject a package for content you don't
know.** The failure modes this rule forbids are real: the format's
lineage dropped triggers and instanced parts on version-skew once, and
that bug is why schema versions gate parsing loudly while everything
else gates softly.

### Strict Mode for Authoring

While runtime consumers (viewers, players) MUST follow the must-ignore rule, authoring tools and validators SHOULD implement a "Strict Mode". In Strict Mode, unknown fields, unregistered extensions, and unmapped properties are treated as validation errors rather than ignored. This prevents silent typos during world generation and ensures emitted packages are fully compliant.

An authority implementing the Authoring profile MUST read the batches it
is sent strictly: a key the format would drop is a refusal with a JSON
pointer to it ([the session log](session.md), "Authoring"). An author is
told about its typo; a viewer reading the world later never has to be.

## Extensions

Extensions are namespaced (`ext-physics`, `ext-avatars`, …) and carry
their own version. *Proposed
([rfcs/string-forms.md](rfcs/string-forms.md)):* an extension's name
SHOULD be `ext-` followed by one or more lowercase ASCII letters, digits
and hyphens, and the registry SHOULD write its version as three
integers joined by dots, each with no leading zero (`0.4.0`) — what
every registered extension already is ([the string forms](grammar.md),
"Extensions"). A reader stays as tolerant as it is.

An extension writes any condition it needs as JSON, never as a string a
reader has to parse, whether in a syntax of its own or one borrowed from
an expression language; and one that gives a string a syntax of its own
brings its rule and cases with it ([the string forms](grammar.md),
"Conditions and new string forms").

The registry —
[`spec/extensions/registry.json`](extensions/registry.json), governed by
[`CONTRIBUTING.md`](../CONTRIBUTING.md) — has two levels:

- **Proposed** — a specification page under `spec/extensions/<name>.md`.
  The name is reserved; the shape is open for experiment.
- **Experimental** — the page, a reference implementation, and
  conformance cases (a metadata-only extension substitutes a round-trip
  test in a reference for cases). An extension leaves experimental when
  two implementers sign off and a producer ships a package using it.

Strict Mode admits an `ext-*` key when the registry names the extension
at either level; an `ext-*` key the registry does not name is a typo,
not an experiment. And until an extension is in the registry at all, its
fields are reserved for private experiment — producers MUST NOT ship
them in packages.

Extensions align with adjacent standards rather than competing with
them: physics extensions SHOULD track the glTF physics drafts
(`KHR_physics_rigid_bodies`, `KHR_implicit_shapes`) and the OMI
proposals; avatars SHOULD use VRM.
