# RFC: Asset content addressing — one reading of asset paths, one rule for hash-named files

**Status:** proposed (2026-12-03). The normative text is in [the
package](../package.md) ("Assets": "Asset paths", "Hash-named files",
"Verifying", "The fields that name a file"), marked proposed there, with
[the world document](../world.md) ("Conventions") and
[security](../security.md) pointing to it; this note states the problem,
the alternatives and the cost, per [CONTRIBUTING](../../CONTRIBUTING.md).
The cases are
[`conformance/asset-addressing/cases.json`](../../conformance/asset-addressing/cases.json);
the Rust reference runs them, applies the path rules in its own ingest,
and walks every conformance world and example package through the list
of fields and the path rules.

## The problem

The package said content addressing is the baseline — "an immutable copy
named by its hash, `assets/<sha256>.<ext>`" — but left a checker nothing
exact to check, and read asset paths two ways.

- **Two readings of a path.** The normative sentence, the world
  document, the mesh and soundtrack field descriptions in the schema and
  the conformance textures world read a reference as a path relative to
  `assets/` (`textures/checker_albedo.png`). The same section's examples
  wrote it with the prefix (`assets/brick.png`), and so did the accepted
  [live-authoring](live-authoring.md) RFC, whose ingest step speaks of
  "a path already in that form" right after naming the copy
  `assets/<sha256>.<ext>`. One published package followed the examples,
  and a renderer pointed at `assets/` resolved its soundtrack to
  `assets/assets/…` and played nothing (2026-09-30). A checker has to
  pick one, and whichever it picks fails something shipped.
- **No name rule.** Nothing said which extension a hash-named copy
  takes, whether its hex is lowercase and all 64 characters, whether it
  may sit in a subfolder, or how a reader tells a hash-named reference
  from a readable one. The reference producer has two writers, and they
  lowercase the extension differently.
- **No reader rule.** A file whose bytes no longer match its name "is
  corrupt", but a reader was told neither to report it nor what to do
  with it.
- **No list of the fields that name a file.** The reference producer
  keeps five lists of "which fields are assets", and they disagree. Its
  live authority's verify leaves out the soundtrack, entity audio and
  creation parts, and its ingest leaves out entity audio; neither of its
  two writers — the live authority and the gallery builder — handles an
  ambience layer's file or the parts of reusable creations. Its world
  import covers creation parts, and only its link command, which takes
  every `path` key at any depth, reaches an ambience layer's file.
- **Path rules by example.** Security forbade absolute paths and `../`;
  a backslash, a drive letter, an empty or `.` segment, a
  percent-escaped `..` that a URL reader decodes, and a `#` that a URL
  reader cuts were nobody's rule.

## The rule

References are file paths relative to `assets/`, not URLs; a hash-named
file lives at `assets/<sha256>.<ext>` and is referenced as
`<sha256>.<ext>`, and a writer must not write a reference whose first
segment is `assets` — a verifying reader reports one. A safe path breaks
none of nine rules, checked in a stated order: not empty, no leading
`/`, no control character, no `\`, no `:`, no `%`, `?` or `#`, then no
empty, `.` or `..` segment. References compare byte for byte; a reader on
a file system that ignores case may resolve as it does, and a verifying
one reports a spelling that differs from the file's. The digest is
SHA-256 of the whole file in 64 lowercase hex characters; the name is
the digest plus the last extension of the source's name in ASCII
lowercase when that extension is ASCII letters and digits, else the bare
digest, so every stored name is a safe path; hash-named files sit
directly in `assets/`. A reference is hash-named when it has no `/` and
the part before its first `.` is exactly 64 lowercase hex characters;
everything else is a readable name that stays valid and promises no
digest by its name. A verifying reader reports, per reference and in a
stated order, an unsafe path, a prefixed reference, a recorded `sha256`
that is not a digest, then either a hash-named path that disagrees with
its `sha256` (without the file) or a missing or corrupt file (with it);
none is a hard error on open, and the host decides whether to load the
file. An authority refuses a batch that sends a reference with any of
them — only what the op itself sends, not what the document already
holds, and not `RemoveAudioEmitter`'s carried audio — may first
normalise a claimed `sha256` (a `sha256:` prefix, upper case), never
renames a file a committed reference names, and checks an existing
hash-named copy before relying on it, replacing a corrupt one or
refusing. One table names the fields: the mesh path (with its
`sha256`), the four material textures, an entity audio file, an ambience
layer's file and the soundtrack, in placed entities, creation parts and
override patches, and an authority stores every one of them by hash.

## The alternatives

**The prefixed reading** (`assets/<sha256>.<ext>` as the reference).
It matches the old examples and one published package, and it makes a
reference a path from the package root. Against it: the normative
sentence, the schema, every conformance world and every package the
reference producer has published read it the other way, and so do the
renderers, which take `assets/` as their base; a prefixed reference
would also have to forbid every path that does not start with `assets/`,
a second rule for the same safety. Choosing it would break the
conformance textures world and the producer's packages; choosing the
relative reading breaks one published package, whose fix is one line in
its build and is tracked separately. The prefix is not silently
accepted either: since the failure it caused was a silent one, a
verifying reader reports it.

**Upper-case recognition** (a 64-character hex name in either case is
hash-named, compared lowercased — what the reference producer's live
authority accepts today). It is lenient to a writer that got the case
wrong. Against it: the naming rule writes lowercase only, so an
upper-case name was never written by a conforming writer, and accepting
it gives one content two spellings, which are two files on a
case-sensitive disk and one on a case-insensitive one. References
therefore compare byte for byte, and an authority commits a reference
byte-identical to the stored file's name. It never renames a file to
get there: a committed reference may name the file, and history at an
earlier revision must still find it; finding the name under another
case, it refuses the batch instead. A reader on a case-insensitive disk
may resolve as the disk does, and a verifying one reports the spelling. Recognition that
matches naming exactly means a hash-named reference is always one string
compare from its digest. An upper-case name stays a readable name, valid
where it is used.

**Subfolders** (`assets/meshes/<sha256>.glb`). Readable folders for a
person browsing `assets/`. Against it: the digest is the identity, so a
folder only adds a second place the same bytes could live, and the
reference producer already stores flat and treats a hash-like name in a
subfolder as a working file. A hash-like name in a subfolder stays
valid — as a readable name, promising no digest.

**Verify as a hard error** (a reader refuses a package with a corrupt
asset, an unsafe path or a malformed record). It is the strictest
reading of "corrupt". Against it: a reader that refuses on open turns
one bad texture into an unreadable world, and it would refuse worlds
that draw today, such as a saved world whose mesh's recorded `sha256`
went stale, which the reference producer loads with a warning. The
format already says a reader is tolerant (a torn log line loses
itself); every one of these is reported, an unsafe path is never
resolved, and the host chooses the rest. An authority's ingest still
refuses a batch that carries one: that is a write, not an open.

**Checking the merged op** (an authority checks every reference the
committed op carries, including what a `ModifyEntity` material patch or a
`ModifyWorld` soundtrack patch merges in from the document). It catches
a legacy reference at the first edit near it. Against it: a package with
one prefixed texture could then take no colour change on that entity,
and one with a prefixed soundtrack no tempo edit, until someone fixed a
reference the edit never touched; and `RemoveAudioEmitter` would refuse
to remove the bad emitter it carries. The authority checks what the op
sends, and a verifying reader reports the rest.

**A corrupt copy stays poisoned** (an authority that finds a hash-named
copy whose bytes do not match its name always refuses). Against it: the
name could then never be used again in that package. Replacing the bytes
with ones that match the name repairs the promise the name makes rather
than changing it, so an authority may; one that does not refuses.

## The cost

- **The spec:** the examples in "Assets" lose their prefix, and four
  subsections, proposed until sign-off, state the rules. No schema
  change: the fields, their types and their descriptions are as they
  were, and no version bump.
- **Versioning.** [versioning.md](../versioning.md) promises that a world
  at schema version N renders under a version-N implementation forever.
  The path rules stop resolving references that were legal file paths
  before — ones holding `%`, `?`, `#`, `:` or a control character, and
  `./`, `//` or a trailing `/`. This is a security exception to that
  promise, not a silent restructuring: each such reference either
  escapes `assets/` on some reader (a URL reader decodes `%2e%2e`, cuts
  at `#`, reads `C:` as a drive) or names a different file on another
  operating system, so no reader could promise to draw it the same.
  What ships holds none: every conformance world and example package
  (the Rust reference walks them all; their ten references are the
  readable texture names of `conformance/textures.json`), the one
  published package's soundtrack (`assets/<sha256>.wav`, reported as
  prefixed but otherwise safe), and the reference producer's stored
  names (`<sha256>.<ext>`, lowercase hex and a lowercased extension), as
  far as its published packages show. A reader that did not verify need
  not start.
- **The reference producer**, whose authority must now:
  - store every referenced asset by hash — entity audio, ambience files
    and creation parts as well as meshes, textures and the soundtrack.
    Its live authority stores none of those three today, and keeps audio
    stems under readable names; its own authoring guide already says
    sounds are stored by hash like meshes and textures. Its live packages
    are git repositories, so the git exception for logical names covers
    those stems as long as the package relies on git, and an export
    rewrites them;
  - check an existing hash-named copy's digest before relying on it, and
    replace a corrupt copy or refuse the batch. Both of its writers trust
    an existing copy without comparing today;
  - normalise claimed `sha256` values only as far as it chooses: it
    strips a `sha256:` prefix today, which the spec allows, and refuses an
    upper-case claim, which the spec also allows — normalising is a MAY,
    and the authoring cases accept either a normalised commit or a
    refusal;
  - stop recognising upper-case names as hash-named. Its verify reports
    every name that is not content-addressed, so upper-case names it
    verifies today become verify problems; its ingest re-stores them in
    lowercase the next time an op references them. A name whose
    extension was lowercased beyond ASCII (`<d>.äb`) stays hash-named and
    verifies as before, since recognition reads only the part before the
    first `.`; its writer stores the bare digest for such an extension
    from now on.
- **The one published package** with a prefixed soundtrack path is now
  reported; its build drops the prefix and its page resolves against
  `assets/` again.
- **The references:** the Rust crate (0.6.0) carries the checks — a
  streaming SHA-256, the recognition and naming rules, the path rules,
  the prefix, a name and a mesh `sha256` against a digest, the one table
  of fields with a raw-JSON walk that rewrites in place and a typed
  walk — and its ingest now refuses an op that sends an unsafe, prefixed
  or malformed reference. That refusal is a behaviour change to the
  binding, so the crate takes a minor bump
  ([versioning.md](../versioning.md), rule 6). To conform, the JS
  reference renderer, which builds URLs from references, needs the path
  check (and, with the Python, Swift and Kotlin references, the same
  ingest refusal) — work this change requires, not one a consumer has to
  ask for, run against the same cases file.
