# The package (L2/L3)

A `.world` is a directory. A zip of that directory is the transport form
for finished, published worlds; the directory is canonical because the
log appends.

The package is **head-first**: `manifest.json` is the world as it is
now. A viewer reads it and nothing else; the history behind it is
there for the tools that want it.

```
thing.world/
  manifest.json            L0  the world now: the state at the tip of main
  state.json               L0  the typed state document
  ops.jsonl                L1  the session log — one JSON entry per line
  snapshots/base.json      L1  the oldest state the log folds from
  snapshots/rev-<N>.json   L1  derived keyframes, never authoritative
  assets/…                 L2  content leaves: glTF meshes, textures, audio
  package.json             L3  metadata: versions, profiles, refs, integrity
  AGENTS.md                    optional: how to change this world, for agents
  .live/                       reserved: an open authority's files, never transported
```

## Head-first

- **`manifest.json` holds the state at the tip of `main`** — the ref
  named `main` in `package.json`, else the log's last entry, else (no log)
  the base. Formally: `manifest.json` is the fold of the path from
  `snapshots/base.json` to that tip ([the session log](session.md)),
  written as a manifest.
- **`snapshots/base.json` holds the oldest state** — the document at
  `base_revision`. It MUST be present when `ops.jsonl` holds edit
  entries; a package whose log holds no edits MAY leave it out, and its
  base is then `manifest.json`. A package with no history at all is just
  `manifest.json` and its assets.
- **Viewers never fold.** The Viewer profile reads `manifest.json` and is
  done. Session readers fold from the base and MAY check that the fold to
  `main` is `manifest.json` (equal as worlds: entities by id, an absent
  field the same as `null`, numbers by value).
- **Only an authority writes** `manifest.json`, `ops.jsonl`,
  `package.json` and `snapshots/` ([the session log](session.md),
  "Authoring"). It writes in this order — append the entry, then
  `package.json` naming the new manifest bytes, then `manifest.json` by
  writing a temporary file and renaming it over — so a reader in another
  process that sees the new manifest also sees the entry and the metadata
  that explain it.
- **A manifest whose bytes `package.json` names is a checkout, not a
  write.** When `manifest.json` changes under an authority and its SHA-256
  equals `package.json`'s `world_sha256`, something that moves whole
  packages (a `git checkout`, a pull, a sync client) changed the package:
  the authority reopens it and shows the new head. Any other change is a
  direct write; the authority refuses it — restores the head and says so
  to whoever asked — because the world changes only through ops.

## `package.json`

```json
{
  "format_version": 2,
  "name": "hello-world",
  "profiles": ["viewer", "player", "session"],
  "base_revision": 0,
  "head_revision": 3,
  "refs": { "main": "e3" },
  "forked_from": null,
  "seed": null,
  "world_sha256": "…",
  "log_sha256": "…",
  "updated_ms": 1790000000123
}
```

| Field | Meaning |
|---|---|
| `format_version` | The package format's own version (this document): **2**, head-first. |
| `profiles` | Which profiles the package uses; readers ignore unknown ones. |
| `base_revision` | The revision `snapshots/base.json` holds. |
| `head_revision` | The revision `manifest.json` holds — the tip of `main`. |
| `refs` | Named tips of the history (e.g., `"main": "entry-id"`). Refs MUST point to an entry `id`, not a file line number, so they survive compaction and branching. |
| `forked_from` | When this package began as a fork: which package, at which entry. |
| `seed` | Reserved for deterministic replay. Not where a generated world's number goes: that is the record of the proposed [`ext-generator`](extensions/generator.md). |
| `world_sha256` / `log_sha256` | Integrity: SHA-256 of `manifest.json` and of `ops.jsonl` as the authority last wrote them. *Proposed ([rfcs/string-forms.md](rfcs/string-forms.md)):* each SHOULD be written as a digest — 64 lowercase hexadecimal characters, no prefix ("Hash-named files"). |

## Canonical text

An authority SHOULD write `manifest.json` in its canonical text, so that
one world is always the same bytes — small diffs, ordinary git merges,
and a `world_sha256` that changes only when the world does:

- UTF-8, LF line ends, a trailing newline; two-space indentation;
- object members sorted by key in code-point order, members whose value
  is `null` left out, empty objects as `{}`;
- the manifest's `entities` in ascending id order (order is a
  serialization detail: readers MUST NOT rely on it);
- arrays whose elements are all plain values (strings, numbers, booleans,
  `null`) on one line, `[0, 1.5, -2]`; other arrays one element per line;
  empty arrays as `[]`;
- numbers in their shortest form that reads back to the same value,
  integral values without a fraction (`2`, never `2.0`); strings escaped
  only where JSON requires it.

The reference writers (`manifest_text` in Rust, `manifestText` in JS)
write the same bytes, and every example package's `manifest.json` is in
this form.

## Assets

Assets live under `assets/`. A world references them by path, relative
to `assets/`: the file at `assets/brick.png` is referenced as
`brick.png`, and the file at `assets/textures/brick.png` as
`textures/brick.png`. A reader MUST treat a reference as a file path,
not a URL. A mesh reference also carries the file's SHA-256 — a missing
or changed file is detected, not silently drawn.

**Content addressing is the baseline.** A referenced asset's bytes MUST
NOT change: history at an earlier revision has to find the bytes it used,
and the package must stay a self-contained, portable database on devices
with no git (mobile included). So the authority stores every asset an op
sends as an immutable copy named by its hash, and the committed
reference points at the copy. *Proposed
([rfcs/asset-content-addressing.md](rfcs/asset-content-addressing.md)):*
that covers every field in "The fields that name a file" below — meshes,
textures, entity audio, ambience files and the soundtrack alike, in
placed entities, creation parts and override patches — and the file
lives at `assets/<sha256>.<ext>` while the reference says
`<sha256>.<ext>`. An author may write and rewrite a working file of any
name; referencing it again stores a new version, and the old one stays.
A file named by a hash that no longer holds those bytes is corrupt
("Verifying", below).

A package that is a git repository MAY let references use logical names
(`brick.png`), with git versioning the bytes — readable asset
diffs in exchange for needing the repository. That is the repository's
choice, not the format's default. An export to the transport form (a zip
of one revision) SHOULD rewrite references to hash-named copies, so the
package verifies without git. And under git the copies cost almost
nothing: they are immutable and content-addressed, so identical bytes
are one git blob, and only genuinely new versions add to the object
store — which any history would.

The four sections that follow are **proposed**
([rfcs/asset-content-addressing.md](rfcs/asset-content-addressing.md)):
their rules hold once the RFC is signed off. The Rust reference and the
conformance cases already follow them; the JS, Python, Swift and Kotlin
references still have to.

### Asset paths

Every asset reference MUST be a safe path. A reader MUST NOT resolve an
unsafe one and reads no file for it ([security](security.md), "Path
Traversal"). A safe path breaks none of these rules, which are checked
in this order; a path that breaks several is reported by the first it
breaks:

1. **not empty** (`empty`);
2. **no leading `/`** (`absolute`);
3. **no control character**, U+0000 to U+001F or U+007F
   (`control-character`);
4. **no `\`** — the separator is `/` (`backslash`);
5. **no `:`** — not a drive (`C:brick.png`), an alternate stream
   (`brick.png:s`) or a scheme (`colon`);
6. **no `%`, `?` or `#`**, which a URL would read as an escape, a query
   or a fragment (`url-character`);
7. **no empty segment** — no `//`, no trailing `/` (`empty-segment`);
8. **no `.` segment** (`dot-segment`);
9. **no `..` segment** (`dot-dot-segment`).

A safe path stays inside `assets/` lexically — a claim about the text
alone. A reader SHOULD NOT follow a symbolic link out of `assets/`,
which a git checkout can create. A reader that builds a URL from a
reference (a web viewer fetching `assets/` over HTTP) MUST percent-encode
each segment, so every character means itself.

**The `assets/` prefix.** A writer MUST NOT write a reference whose
first segment is `assets`: references are already relative to
`assets/`. A reader resolves such a reference as written — `assets/x.wav`
names `assets/assets/x.wav` — and a verifying reader MUST report it
(`prefixed`).

**Comparison.** A reader MUST compare references byte for byte —
case-sensitively, with no Unicode normalisation — and MUST resolve them
so where its file system can. A reader on a file system that ignores
case or normalises Unicode (the defaults on macOS and Windows) MAY
resolve as that file system does; a verifying reader SHOULD report a
reference whose spelling differs from the name of the file it resolved
to, when it can see that name. Writers SHOULD write NFC, and SHOULD NOT
use names a common file system refuses or alters — Windows reserved
names (`CON`, `NUL`, …) and segments that end in a dot or a space.

The rules are the same for a manifest, a log entry and a batch an
authority ingests.

### Hash-named files

- **The digest** of a file is the SHA-256 of its entire bytes, written as
  64 lowercase hexadecimal characters (`0-9`, `a-f`), with no prefix.
- **The name.** A writer that stores a hash-named copy MUST name it by
  the digest of its bytes, then `.` and the last extension of the
  source's name lowercased in ASCII; or the bare digest when the source's
  name has no extension, or when that extension, lowercased, is anything
  but one or more ASCII letters and digits. The source's name is the text
  after the source path's last `/` or `\`. Its last extension is the
  text after its last `.`, when that `.` is neither the first nor the
  last character of the name: `models/rock.GLB` stores as
  `<sha256>.glb`, `scene.tar.gz` as `<sha256>.gz`, and `v1.2/README`,
  `.hidden`, `x.ÄB` and `clip.w:av` as the bare `<sha256>`. Every stored
  name is therefore a safe path. Nothing is sniffed; the extension is a
  hint for readers, and the digest is the identity.
- **Placement.** A writer MUST put hash-named files directly in
  `assets/`, never in a subfolder: the reference is the name alone. An
  authority storing a copy MUST commit a reference byte-identical to the
  stored file's name. It MUST NOT rename a file that a committed
  reference names; if it finds the name it would write already present
  under another spelling (another case, on a file system that ignores
  case), it MUST refuse the batch.
- **Recognition.** A reference is **hash-named** when it contains no `/`
  and the part before its first `.` (the whole reference, when it has no
  `.`) is exactly 64 lowercase hexadecimal characters; it promises those
  64 characters as its file's digest. Every other reference is a
  **readable name** — `textures/brick.png`, a 64-character name in
  upper case, a hash-like name in a subfolder — and stays as valid as it
  is today: its name promises no digest, and a verifying reader checks
  nothing about it but the path rules, the `assets/` prefix and, for a
  mesh, its recorded `sha256`.
- **The mesh `sha256`** MUST be the digest of the referenced file's
  bytes, in the same form. When the mesh's path is hash-named, the two
  MUST agree.

### Verifying

An asset is **corrupt** when its bytes do not match what its reference
promises: a hash-named file whose digest is not its name's
(`name-mismatch`), or a mesh whose recorded `sha256` is not its file's
digest (`recorded-mismatch`). A reader is not required to verify. One
that does MUST report, for each reference, the first of these that
holds, in this order:

1. an unsafe path (`unsafe-path`), which it never resolves;
2. a prefixed reference (`prefixed`);
3. a recorded `sha256` that is not a digest — upper case, a `sha256:`
   prefix, not a string (`not-a-digest`);
4. then, **when it does not read the file**: a hash-named path whose
   recorded `sha256` says another digest (`name-disagrees`);
   **when it reads the file**: a missing file (`missing`), then a
   hash-named file whose bytes are not its name's (`name-mismatch`),
   then a recorded `sha256` that is not the bytes' digest
   (`recorded-mismatch`). With the bytes in hand, a name that disagrees
   with its record is one of the last two.

**None of these is a hard error on open:** the world still reads, and a
renderer draws what it can. Whether a reader still loads a corrupt,
prefixed or disagreeing asset is the host's choice. The names in
parentheses are the outcomes `conformance/asset-addressing/cases.json`
uses ([conformance](../conformance/README.md), "Asset content
addressing").

**An authority** storing assets for a batch ([the session
log](session.md), "Authoring") checks the references **the op itself
sends** — the values in the op as the author wrote it, before any merge
with the document — and MUST refuse an op that sends one with any of
these outcomes: a refusal of the batch, which is not an open. A
reference the document already holds and the op does not send is left
to a verifying reader, so a legacy reference never blocks an edit that
does not touch it; sending the corrected path in the same op fixes it.
`RemoveAudioEmitter`'s carried `audio` is an undo record the fold
ignores: it is neither stored nor refused. An undo is a batch like any
other, so one that sends a reported reference back is refused.

The authority MAY first normalise a claimed mesh `sha256` written with a
`sha256:` prefix or in upper case to the bare lowercase digest; it then
checks the normalised form and commits it. It MUST NOT overwrite a
hash-named file whose bytes match its name. Before relying on one already
present under the name it would write, it MUST check that file's digest.
On a mismatch it MAY replace the file with the bytes it is storing, which
do match the name — that repairs the promise rather than changing it —
and otherwise MUST refuse the batch and leave the file as it is.

### The fields that name a file

These are every field of the world document that names an asset file,
in an entity — a placed entity, the parts of a reusable creation, and
an instance's per-part override patches alike — and in the scene-wide
fields:

| Where | Field | Kind |
|---|---|---|
| entity | `mesh_asset.path`, with its `mesh_asset.sha256` | mesh |
| entity | `material.base_color_texture`, `material.metallic_roughness_texture`, `material.normal_map_texture`, `material.emissive_texture` | texture |
| entity | `audio.source.File.path` | audio |
| world | `ambience[].source.File.path` | ambience |
| world | `soundtrack.path` | soundtrack |

The ops that carry these values carry the same fields, and only these:
the entity of `SpawnEntity` and the patch of `ModifyEntity` (override
patches included), the `audio` of `SpawnAudioEmitter` and
`RemoveAudioEmitter`, the `ambience` of `SetAmbience`, the soundtrack,
ambience and creations of `ModifyWorld`'s patch, and every op of a
`Batch`, recursively. Extension blocks (`ext-*`) and a trigger's host
action name no asset file; an extension that adds one lists it in its
own page. The order a walk visits references in is not normative.
`conformance/asset-addressing/cases.json` carries this list, a walk of
one manifest and one batch that between them hold every place and every
op above (with fields no walk may visit), and the path, naming and
digest cases every reference runs. The RFC is
[`rfcs/asset-content-addressing.md`](rfcs/asset-content-addressing.md).

Meshes are glTF (`.glb`); textures are PNG; audio formats are determined by
the Player profile (e.g., OGG, WAV, MP3). The package never invents leaf
formats — it composes them.

## Git

A package MAY be a git repository — an optional layer for desktop
workflows, never a dependency: a `.world` is fully self-contained
without it (see *Assets*). When it is, git carries the history the
format describes, and an authority:

- makes every committed batch a git commit, authored by the batch's
  author, with the entry's `message` as the subject;
- keeps `.live/` out of the repository (`.gitignore`) and marks
  `ops.jsonl` `merge=union` (`.gitattributes`): concurrent appends merge
  as a union;
- reads branches, refs, forks and transport as git's. A branch of the
  package is a git branch; `package.json`'s `refs` and `forked_from` MAY
  then be left out.

Because `manifest.json` is the head, every commit holds a whole world:
seeking is reading a commit's `manifest.json`, and replay is walking
commits ([the session log](session.md), "Replay and determinism"). Git
does not merge worlds by meaning; the canonical text keeps most textual
merges clean, and a merge that conflicts is resolved as the session log
merges branches.

## The live folder

These are conventions, not format semantics: tools that open a package
for editing use them so that any agent can find its way in.

- **`AGENTS.md`** — how to read the world and how to change it. Agents
  that read such files on their own then need no other instruction.
- **`.live/endpoint.json`** — written by an open authority: the URL of
  its local API, a token, and its process. The API takes batches of ops
  ([the session log](session.md), "Authoring"), undoes, reports the
  history, renders the current view, and reports what the person has
  selected. An MCP server over the same calls is an equal way in.
  `.live/` is never transported and never versioned.
- **A read-only `manifest.json`** — an authority MAY clear the file's
  write permission while it holds the package, so that a direct write
  fails at once instead of being undone later. Tools that replace files
  (a git checkout) still work.

## Integrity and tolerance

Writers SHOULD refresh `log_sha256`, `world_sha256` and `head_revision`
whenever the log appends, and SHOULD snapshot periodically (e.g., every
1,000 revisions or 5MB of log growth). Keyframes for seeking: read at
revision N = nearest base-or-snapshot ≤ N, then fold forward.

Readers MUST be tolerant: a torn last log line loses at most itself and
is skipped (and countable); the fold stops at the first entry that no
longer applies. Integrity hashes, when present, SHOULD be checked before
trusting a package from a third party.

Engines SHOULD implement a "Safe Mode" boot that explicitly warns the user
if a session log contains operations from profiles or extensions they do
not have installed. This prevents silent erasure of custom content when
saving the world back to disk.

## Exports from other systems

A producer that keeps its own live truth — rows in a database, a scene
format of its own — MAY export a world and the history of how it was
built as a package. The export is a view of that truth, never its
authority, and it is a package like any other: every rule above applies
in full. In particular:

- **`manifest.json` is a snapshot** of the producer's state at export,
  in canonical text, and `snapshots/base.json` is the state at the
  start of the recorded history — an empty world, when the history is
  complete.
- **`ops.jsonl` is a replayable history**: one entry per recorded event
  or batch, in the order they happened, each with an `author` naming
  who (under the producer's own privacy policy; a pseudonym is a name)
  and an `author.source` saying how — `hand`, `library` or `ai` ([the
  session log](session.md), "The entry"). An exporter that cannot label
  an entry leaves `source` out rather than guessing.
- **The fold must hold.** `manifest.json` MUST equal the fold of the
  exported log over the base ("Head-first"), and an exporter MUST check
  that before it writes `package.json`'s hashes, since nothing else
  will. Where a recorded event has no edit form — a moderation
  redaction, a thinned span — the exporter writes the resulting state
  as an edit by the host, not a gap.
- **Time to the day is enough.** `timestamp_ms` MAY be coarsened to the
  day for a public history; the format requires no finer time, and a
  replay keys on `clock` entries, never on entry timestamps.
- **No prompt by default.** Generation lineage goes in
  `meta["ext-provenance"]` when the exporter chooses to write it, and
  its `prompt` is left out unless the author opted in — the
  [provenance](extensions/provenance.md) page's scrub rule, as the
  default for every exporter.
- **Declare what you used.** `package.json`'s `extensions` lists every
  extension the package carries — [`ext-h3`](extensions/h3.md) for a
  globe producer's cell frames — and shapes the format lacks are mesh
  assets, never private keys.

The RFC is [`rfcs/history-exports.md`](rfcs/history-exports.md).
