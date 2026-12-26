# RFC: The string forms — one grammar for the strings with a syntax, and no second syntax for the format

**Status:** proposed (2026-12-11). The grammar is
[the string forms](../grammar.md), a restatement that cites the pages
owning each rule and decides nothing; its cases are
[`conformance/grammar/cases.json`](../../conformance/grammar/cases.json),
which the JS tests run through the grammar itself and the Rust and Python
references through their own functions. Five writer rules the pages did
not state, and every reference already followed, are added to their
pages marked proposed: an extension's name and version
([profiles](../profiles.md), "Extensions"), the integrity hashes ([the
package](../package.md), "`package.json`"), an entry id computed from
content ([the session log](../session.md), "Entry identity, forks and
branches") and the form of a state key ([the state document](../state.md),
"Rules"). This note states the question, the problem, the alternatives
and the cost, per [CONTRIBUTING](../../CONTRIBUTING.md). Of its open
questions the maintainer decided the seventh on 2026-12-24: which dot of
a state key separates a map's name from the key under it. The longest
declared prefix was taken; it is the state page's rule in all five
references, pinned by
[`conformance/state/dotted-map-names.json`](../../conformance/state/dotted-map-names.json),
and the alternatives stay below as the record.

## The question

Should the format be rethought as a more human-readable text with a
formal grammar — a YAML authoring form, or a language of its own — the
way a semantic-model interchange format might be? This note's answer
is **no second syntax**; merging it is what would make that the
format's. On 2026-12-11 the maintainer chose three small additions in
its place: the two in this note, and a third, a generated skeleton of
the world document, in a change of its own.

The reasons, each true of this repository:

- **The JSON is already readable, and one world is one text.** An
  authority writes `manifest.json` in its canonical text — sorted keys,
  two-space indentation, plain arrays on one line, the shortest numbers —
  "so that one world is always the same bytes" ([the
  package](../package.md), "Canonical text"), and the Rust and JS writers
  produce the same bytes. A diff of a world reads as a diff of the world.
- **People read these files; authorities write them.** Only an
  authority writes `manifest.json`, `ops.jsonl`, `package.json` and
  `snapshots/` ([the package](../package.md), "Head-first"); people and
  agents change a world by sending ops. A syntax tuned for hand-writing
  would serve the one role the format has taken away from hand-written
  files.
- **A second syntax costs ten programs.** There are five references
  (JS, Rust, Python, Swift, Kotlin). Each would need a parser and a
  writer for the new form, and a corpus to keep the ten equal, for a
  text every one of them can already read as JSON.
- **YAML's loaders do not agree with each other.** The same four values
  — `yes`, `010`, `1e3`, `2026-12-11` — load as `true`, `8`, the string
  `"1e3"` and a date under Ruby's Psych 5, a YAML 1.1 loader; as the
  string `"yes"`, `10`, `1000` and the string `"2026-12-11"` under the
  `yaml` npm package 2, a YAML 1.2 core-schema loader; and as `"yes"`,
  `10`, `1000` and a date under js-yaml 4 — whose previous major, js-yaml
  3, reads `010` as `8`. Three loaders, three readings, and a fourth
  between two majors of one of them. A format that used YAML would have
  to tell its authors to quote, which is JSON's rule with more ways to
  get it wrong.

What the format does have is strings with a syntax of their own: asset
paths, digests, hash-named files, entry ids, extension names, H3 cells.
Those are the subject of the rest of this note. The pattern is the one
Apache Ossie (incubating) uses for its own documents: the document stays
schema-checked data, and a formal grammar exists only for the strings
inside it that carry a syntax, as a reference artifact beside the
normative prose, with accept and reject cases any parser can run.

## The problem

Each string form was stated in prose on the page that owns it, and only
two of them had a pattern in a schema (`ext-h3`'s cell and body).
Nothing let an implementer check a parser of the others, so a reader
built from the prose could drift unseen, and the survey below found four
places where the references already read a form differently from each
other or from a page (open questions 1, 5, 6 and 7). Nothing told a
contributor what a new string syntax must bring, or that a condition is
better written as JSON than as a string.

### The survey

Every place where a spec page, an extension page, a schema or a
conformance README gives a string a syntax of its own (not an enum the
schema lists, not free text). **Stated**: the syntax follows from the
page and the schema without guessing. **In part**: some of it is open.
**Not stated**: the page names the string and says nothing of its form.

| Form | Owning page | Verdict | The references today |
|---|---|---|---|
| safe asset path | package.md, "Asset paths" | stated (proposed) | Rust `check_asset_path`; the others still have to |
| prefixed reference | package.md, "The `assets/` prefix" | stated (proposed) | Rust `check_reference` |
| digest | package.md, "Hash-named files" | stated (proposed) | Rust `is_digest` |
| hash-named reference | package.md, "Recognition" | stated (proposed) | Rust `content_address` |
| stored name | package.md, "The name" | stated (proposed) | Rust `stored_name` |
| claimed digest | package.md, "Verifying" | stated (proposed) | Rust `normalize_digest` |
| `world_sha256`, `log_sha256` | package.md, "`package.json`" | in part → proposed | all five write lowercase hex; the examples agree |
| `result_hash` | session.md, "The op kinds" | not stated | carried, never checked |
| synthesized entry id `line-<n>` | session.md, "Entry identity" | stated | all five |
| entry id computed from content | session.md, "Entry identity" | in part → proposed | all five write `sha256:` and lowercase hex |
| any other entry id | session.md, "Entry identity" | not stated | opaque strings |
| snapshot `rev-<N>` | session.md, "Snapshots" | stated | all five |
| an integer in a name (`line-<n>`, `rev-<N>`, `<name>-<n>`) | session.md, "Entry identity", "Snapshots", "The merge rules" | not stated: the grammar's reading (question 11) | all five print an integer; none parses one back |
| snapshot `entry-<id>` | session.md, "Snapshots" | in part | all five rewrite characters the page does not mention (below) |
| name a merge gave, `<name>-<n>` | session.md, "The merge rules, exactly" | stated | all five |
| op kind names | session.md, "Compatibility" | in part | fixed lists (below) |
| ref and branch names | package.md, "`package.json`", "Git" | not stated | opaque strings |
| extension name | profiles.md, "Extensions" | in part → proposed | four readers agree, Rust reads more (below) |
| extension version | registry.json | not stated → proposed | no reference reads it |
| state field names and dotted keys | state.md, "Rules" | in part → proposed (the form); decided 2026-12-24 (which dot, below) | all five resolve the longest declared map name followed by a dot (below) |
| entity name, instance part `<instance>/<part>` | world.md, "Identity", "Reuse" | free text; the part form constrains nothing | no check |
| H3 cell, body | h3.md; `ext-h3.schema.json` patterns | stated | JS `frameOf` refuses a malformed cell; Rust carries any string; neither checks the body |
| chess square, Go point | game.md, "chess", "go" | stated (proposed extension) | none implements `ext-game` |
| chess notation, FEN | game.md | another standard's (PGN, FEN) | none |
| `game.position` map key, refusal text | game.md | in part | none |
| `ext-visibility`'s `hidden_from` | visibility.md | not stated | none |
| ABC notation, SPDX licence | world schema | another standard's | carried |

Everything else that is a string is an enum the schema lists, a
vocabulary a page lists (`author.source`, `profiles`, a walk's `kind`),
or free text (names, descriptions, dialogue). No date or time is written
as a string: `timestamp_ms` and `updated_ms` are integers, including the
export contract's day-coarse time.

## What this adds

- **[The string forms](../grammar.md)**: one ABNF (RFC 5234, RFC 7405's
  `%s` for case), seventeen entry rules for the stated forms, each citing
  its page, over a string's code points after JSON decoding. It is the
  last page of the reading order, marked as a restatement, and not one
  of the normative definitions: where it and a cited page disagree, the
  page is right and the grammar has a bug.
- **[`conformance/grammar/`](../../conformance/grammar/README.md)**:
  strings that must and must not match each entry rule, with a reason
  each — every boundary of every character range, upper case where lower
  is required, the empty string. Real strings are collected when the
  tests run rather than copied: every asset reference, digest, extension
  name and version, H3 cell and body, entry id of a stated form,
  `rev-<N>` snapshot, merged name, declared state field and key a
  `state` op writes in `conformance/`, `examples/` and the registry.
  CI's schema job parses the file with the other case files.
- **A test that runs the grammar.** `js/test/grammar.test.mjs` extracts
  the page's `abnf` blocks, parses them with a small ABNF interpreter
  written for the tests (`js/test/abnf.mjs`, outside the published
  package and the type build, with tests of its own on tiny grammars,
  among them that alternation is not ordered choice), and fails when the
  grammar is not one self-contained rulelist, when the cases name a rule
  it lacks or a rule has no cases, and on any case. It checks that the
  grammar agrees with
  [`asset-addressing/cases.json`](../../conformance/asset-addressing/cases.json)
  on every case that is a question of syntax: whether a path is safe or
  prefixed, whether a sha256 is a digest or can be normalised, whether a
  name is hash-named, the form of each stored name. The order the path
  rules are checked in, the mapping from a source to a stored name and
  every comparison with bytes stay that suite's.
- **The references where they decide a form.** The Rust reference runs
  the asset cases through `check_asset_path`, `check_reference`,
  `is_digest`, `content_address` and `normalize_digest`; the Python
  reference runs the extension-name cases through its op classifier
  (which recognises an extension op by its name exactly as the JS, Swift
  and Kotlin readers do); the JS reference runs the H3 cell cases through
  `frameOf` and checks that `computeEntryId` and `buildHistory` write the
  two entry id forms. All agree with every case.
- **Five writer rules, proposed**, each leaving every reader exactly as
  tolerant as it is: an extension's name is `ext-` and one or more
  lowercase ASCII letters, digits and hyphens; its registry version is
  three integers joined by dots; `world_sha256` and `log_sha256` are
  written as digests; an entry id computed from content is `sha256:` and
  the digest; a state field's name and a `state` op's key are one or more
  non-empty segments joined by single dots. The evidence for each is under "The open questions".
- **Two rules for contributors**: conditions are data — never a string
  a reader has to parse, whether the syntax is the format's own or an
  expression language's — and a string form brings its grammar, while a
  notation another standard defines names that standard and gets a rule
  here only when a reference has to parse it (the grammar page, "Conditions and new string
  forms"; [CONTRIBUTING](../../CONTRIBUTING.md); [profiles](../profiles.md),
  "Extensions").

What it leaves out, on purpose: any second syntax; any `pattern` in the
normative schema; a rule for any form a page leaves open; the notations
of other standards the pages defer to (FEN, standard algebraic notation,
ABC, SPDX, JSON Pointer), which the grammar page lists; the order of the path rules and which outcome a verifying reader
reports, which stay the asset suite's; and any change to a reference's
behaviour or API.

## The open questions

For each, what is open, what the references do, one recommended wording
as a writer rule, and whether it was added.

1. **Extension names** ([profiles](../profiles.md), "Extensions").
   Open: everything after `ext-`. The JS, Python, Swift and Kotlin
   readers recognise `ext-` and one or more of `a-z`, `0-9` and `-`; the
   Rust reader takes any key that starts with `ext-` (so `ext-` alone and
   `ext-Foo` are extensions to Rust, unknown fields to the others; a
   non-strict fold drops neither, and strict mode refuses both, with
   different reasons). Recommended: *an extension's name SHOULD be `ext-`
   followed by one or more lowercase ASCII letters, digits and hyphens.*
   **Added**, proposed: every name it admits, all five readers recognise
   as an extension; every name in the registry, in a `package.json`'s
   `extensions` and as a key anywhere in `conformance/` and `examples/`
   (98 strings, `ext-future-opaque` among them) satisfies it, and so do
   names other drafts reserve. The Rust reader's wider reading stays.
2. **Extension versions** (the registry). Open: the form. Every entry
   writes `MAJOR.MINOR.PATCH`; no reference reads it. Recommended: *the
   registry SHOULD write a version as three integers joined by dots, each
   with no leading zero.* **Added**, proposed: all eight versions satisfy
   it.
3. **The integrity hashes** ([the package](../package.md),
   "`package.json`"). Open: hex or not, case, prefix. All five
   references hash with lowercase hex, and every reference's head-first
   test compares its own hash with the recorded value as a string, so an
   upper-case `world_sha256` already fails all five. Recommended: *each SHOULD be written as a
   digest.* **Added**, proposed: the four example packages' values
   satisfy it.
4. **Entry ids** ([the session log](../session.md), "Entry identity").
   Open: the form of an id computed from content, and of any other id.
   All five references compute `sha256:` and 64 lowercase hex
   characters; the examples write `e1` to `e5`. Recommended: *an id
   computed from content SHOULD be written as `sha256:` followed by the
   digest.* **Added**, proposed, for computed ids only; no id in the
   repository's data has that prefix and differs. Other ids stay free:
   recommending a character set for them belongs with the next question.
5. **Snapshots named after entries** ([the session log](../session.md),
   "Snapshots"). The page writes `snapshots/entry-<id>.json`; an id may
   hold characters a file name cannot. All five references replace each
   character outside `A-Z a-z 0-9 . _ -` with `_` — which the page does
   not say — and they disagree at the edges: JS and Kotlin replace per
   UTF-16 unit, so an astral character becomes `__`; Swift replaces per
   grapheme cluster, so `e` and a combining accent become one `_`; Rust
   and Python replace per code point; and JS and Python treat an empty id
   as none (`rev-<N>`), where Rust, Swift and Kotlin write
   `entry-.json`. Recommended: state the
   replacement on the page, per code point, and that an empty id is
   none. **Not added**: the references disagree; this is a finding for
   the page's owner, and the snapshots are derived files, so nothing
   breaks today.
6. **Op kind names** ([the session log](../session.md),
   "Compatibility"). "Edits MUST be PascalCase, History kinds MUST be
   lowercase" leaves open digits, acronyms and the hyphen, and whether an
   `ext-*` op is a history kind under the rule: [`ext-game`](../extensions/game.md)
   calls its op "a lowercase history kind", while the Python reference
   documents extension names as outside the case rule. Recommended:
   *a new edit kind SHOULD be an upper-case ASCII letter followed by ASCII
   letters and digits; a new history kind a lower-case ASCII letter
   followed by lower-case letters, digits and hyphens, `ext-*` included.*
   **Not added**: a page and a reference read the rule two ways, and
   only spec authors mint kinds, so a producer has no writer rule to
   follow.
7. **State keys** ([the state document](../state.md), "Rules"). Open:
   what a field name may hold, and which dot separates a map's name from
   the key under it. At the survey all five references split at the
   **first** dot, so a key under a map whose own name holds a dot never
   reached the map: [`ext-game`](../extensions/game.md) declares
   `game.position`, `game.captures`, `game.score` and `game.seat` as
   maps and writes `game.position.40`, `game.captures.<seat>`,
   `game.score.p1` and `game.seat.<seat>`, which every reference folded
   as undeclared keys. Recommended: the state page decides between the
   first dot (and `ext-game` renames its maps) and the longest declared
   prefix (and the five folds change). **Not added** at the time: the
   page that would hold the rule and the extension that relies on it
   disagreed, and the remedy was a decision, not a restatement.

   **Decided (2026-12-24):** the maintainer took the longest declared
   prefix and turned down the first dot, so `ext-game` keeps its names
   and the five folds change: a key under a map whose name holds a dot,
   carried as undeclared, now sets that entry. The rule: an exactly
   declared field wins, and otherwise the longest declared non-empty map
   name followed by a dot claims the key, the rest naming the entry.
   [The state document](../state.md) states it, all five references
   resolve it, and
   [`conformance/state/dotted-map-names.json`](../../conformance/state/dotted-map-names.json)
   pins it in each reference's own suite: the case fails on each fold as
   it was and passes as it is.

   The **lexical form** of a key does not depend on that answer, and
   **was added**, proposed: *a field's name, and a key of a `state` op,
   SHOULD be one or more segments joined by single dots, none of them
   empty.* It is safe under either answer, because neither splits a key
   into an empty part when no segment is empty; and no key in the
   repository's data (every declared field and every `state` op's key in
   `conformance/` and `examples/`, eight strings at the survey and
   nineteen with the state fold case) or written on the state and game
   pages has an empty segment. One more reason a writer keeps segments
   non-empty was found at the survey: on a key that starts with a dot,
   the Rust fold split (`split_once('.')` gave an empty map name), where
   the JS, Python, Swift and Kotlin folds did not (they need the dot
   after the first character). It showed only when a field named with the
   empty string was declared as a map; the rule decided above claims a
   key only under a non-empty map name, so no fold splits there now.
8. **`result_hash`** ([the session log](../session.md), "The op kinds").
   Not stated beyond the example `"sha256:…"`. The `speedrun-fork`
   example writes `sha256:` and 32 hex characters, `hello-world` 64.
   Recommended: *SHOULD be `sha256:` and a digest, or absent.* **Not
   added**: existing data breaks it.
9. **Refs, branch names and entity names.** Not stated, and
   recommended to stay so: a ref is a name for people (`main`,
   `moat-variant`), a git-backed package's branches follow git's rules
   already ([the package](../package.md), "Git"), and an entity name is
   free text whose only rules are uniqueness and the two forms a page
   gives it (a merged name, an instance part). Whether an empty name is a
   name is the one question worth asking the identity rule. **Nothing
   added.**
10. **`ext-game`'s strings.** Its squares and SGF points are stated and
    in the grammar. Its chess notation and its positions are another
    standard's (standard algebraic notation as PGN writes it, and FEN),
    and by the rule for borrowed notations they bring no rule here; the
    page names both standards, though not a version of either. Its
    `game.position` keys are "a decimal string key" with leading zeros
    unstated; its refusal reasons (`illegal move: ko`) are text. When it
    becomes experimental, its reference runs the square and point cases.
11. **Integers in a name.** The session log writes `line-<n>`,
    `snapshots/rev-<N>.json` and `<name>-<n>`, and stops: neither it nor
    the package page says how the number is written. The grammar reads
    it as JSON writes an integer, decimal with no leading zero, because
    all five references make these names by printing an integer
    (`line-${n}`, `format!("snapshots/rev-{revision}.json")`,
    `f"{name}-{n}"` and their kin) and none parses one back. The reject
    cases `line-01`, `snapshots/rev-042.json` and `lighthouse-02` rest
    on this reading, not on a stated rule; the grammar page says so
    where it states the reading. Recommended: one clause on the session
    page, *written in decimal with no leading zero.* **Not added**: no
    page asked for it, and nothing reads the number back; it is the
    owner's to state or leave.

## Extensions and the two new rules

Read against the rules this change adds (the grammar page, "Conditions
and new string forms"):

- **Conditions are data.** No proposed or experimental extension writes
  a condition as a string. The core's own trigger condition,
  `requires_item`, is a field. [`ext-npc`](../extensions/npc.md) lists
  "a condition on a node" under "What is not here"; a version that adds
  one writes it as JSON. [`ext-game`](../extensions/game.md) keeps its
  rules out of the package entirely.
- **A string form brings its grammar.** [`ext-game`](../extensions/game.md),
  proposed before the rule, gives strings syntaxes of its own — squares,
  SGF points, decimal map keys — and brings no cases and no reference
  that runs them. This change restates the squares and points in the
  grammar and does not edit the extension; when it becomes experimental,
  the rule asks for a reference that runs their cases, and for a rule for
  its map keys if a reference parses them. Its chess notation and FEN
  positions are another standard's: the rule asks only that the page
  name those standards, which it does (without a version), and no
  grammar for them here unless a reference of this format comes to parse
  them. The core's `Abc` notation and SPDX licence are in the same case,
  named in the schema.

## The alternatives

- **A YAML authoring form.** Rejected for the reasons under "The
  question": ten more programs, loaders that disagree, and an authoring
  role that ops already fill.
- **A text language of the format's own.** The cost of YAML without its
  readers: a grammar for every construct of the document, and a parser
  and a writer in each reference, kept equal forever.
- **`pattern`s in the normative schema for these forms.** It would buy a
  check every JSON Schema validator already runs, and the forms would be
  machine-readable where the data model is. It would cost three ways.
  The schema is generated from the Rust types and copied into four
  packages, so each pattern is a Rust attribute, a regeneration and four
  drift tests. A pattern refuses: a world whose mesh `sha256` carries a
  `sha256:` prefix, or whose soundtrack is still `assets/…`, reads
  today and is reported by a verifying reader, but would fail validation
  — the asset rules chose "report, don't refuse on open" on purpose. And
  a regular expression is a third dialect (ECMAScript's, as JSON Schema
  has it) to keep equal to the prose. The two `ext-h3` patterns stay
  where they are; the grammar restates them.
- **A parser-generator grammar** (PEG, ANTLR, a regex per form). ABNF is
  the IETF's notation for exactly this — short string forms in
  protocols — and needs no tool to read; a PEG's ordered choice would
  read differently from the prose's "and", and a generator's input binds
  every reader to that generator.
- **Doing nothing.** The forms stay prose; the drift found above stays
  unseen until a world fails somewhere, and the next string syntax
  arrives with no rule for what it must bring.

## The cost

A contributor now keeps three things in step when a page gives a string
a syntax: the page's sentence, the grammar's rule and its cases — and,
where a reference decides the form, that reference's runner. When a
page's sentence changes, its rule and cases change in the same pull
request. CI checks it for them: the JS suite parses the grammar page on
every run (a broken rule, an undefined or unused one, or a flipped case
fails it), checks every real string in the repository against its rule,
and checks agreement with the asset suite; the Rust and Python suites
fail when their functions and the cases part. The interpreter is about
four hundred lines of test code with no dependency. Nothing changes for
a reader, a writer or a package: no schema, type, API, version or
existing conformance file changes, and the five proposed writer rules
describe what every reference and every package already does.
