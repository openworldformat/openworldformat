# The string forms (a restatement)

Some strings in a `.world` package have a syntax of their own: an asset
path, a digest, a hash-named file, a synthesized entry id, an extension's
name, an H3 cell. Each is defined in prose on the page that owns it, and
this page restates those definitions as one grammar, in ABNF
([RFC 5234](https://www.rfc-editor.org/rfc/rfc5234), with
[RFC 7405](https://www.rfc-editor.org/rfc/rfc7405)'s `%s` for
case-sensitive strings), so that you can check a parser of them against
something exact.

**This page restates; it decides nothing.** Every rule cites the page
and section that own it. Where this page and a cited page disagree, the
cited page is right and the grammar has a bug; where the cited page and
a schema disagree, the schema is right, as everywhere
([the specification](README.md)). This page is not one of the normative
definitions. A rule marked *proposed* restates a sentence its page marks
proposed, and holds when that sentence does.

[`conformance/grammar/cases.json`](../conformance/grammar/cases.json)
holds strings that MUST and MUST NOT match each entry rule below, and the
JS package's tests run this page's ABNF over them.

## Reading the rules

- **What a rule ranges over.** A rule matches a string's Unicode code
  points after JSON decoding: `"a\u0000b"` is three code points, and an
  escaped lone surrogate (`"\ud800"`) is one code point, U+D800, which
  no rule here treats differently from any other. A rule matches the
  whole string, never a part of it.
- **Letter case.** A quoted string in ABNF matches in either case
  (`"ab"` matches `AB`), and so does the core rule `HEXDIG`. Every rule
  here where case matters says so with `%s"…"` or a `%x` range;
  `HEXDIG` appears once, where the format takes either case on purpose.
- **Integers in a name.** Where a page writes a number into a name
  (`line-<n>`, `rev-<N>`, `<name>-<n>`), the number is written as JSON
  writes an integer ([RFC 8259](https://www.rfc-editor.org/rfc/rfc8259),
  section 6): decimal digits with no leading zero.
- **What is beyond a grammar.** A rule says which strings have the form.
  Whether a hash-named file's bytes hash to its name, whether a cell's
  resolution is the one its index encodes, whether a name is unique or a
  square is on the board: those are rules of the cited pages that no
  grammar states, and the comment beside each rule points to them.

## Entry rules

The rules a string is checked against; the others are their parts.

- `asset-path`, `prefixed-asset-path`, `digest`, `hash-named-reference`,
  `stored-name`, `claimed-digest` — assets
- `synthesized-entry-id`, `content-entry-id`, `snapshot-rev-path`,
  `merged-name` — the session log
- `extension-name`, `extension-version` — extensions
- `h3-cell`, `h3-body` — `ext-h3`
- `chess-square`, `go-point` — `ext-game`

## Shared parts

```abnf
lower-hex   = %x30-39 / %x61-66       ; 0-9 and a-f, lower case only
lower-alpha = %x61-7A                 ; a-z
decimal     = "0" / %x31-39 *DIGIT    ; an integer as JSON writes it
any-char    = %x00-10FFFF             ; any code point
not-slash   = %x00-2E / %x30-10FFFF   ; any code point but "/"
```

## Assets

From [the package](package.md), "Assets", whose four sections are
*proposed* ([rfcs/asset-content-addressing.md](rfcs/asset-content-addressing.md)).

**A safe path** ("Asset paths"): one or more segments joined by `/`,
none of them empty, `.` or `..`, and no character the nine rules refuse.
`textures/brick.png`, `.hidden` and `Brick Wall (1).png` are safe;
`../x`, `a//b`, `C:x` and `100%.png` are not.

```abnf
asset-path = segment *( "/" segment )
                    ; rules 1, 2 and 7: not empty, no leading "/",
                    ; no empty segment, no trailing "/"
segment    = non-dot *path-char          ; rule 8: not "."
           / "." non-dot *path-char      ; rule 9: not ".."
           / ".." 1*path-char
path-char  = non-dot / "."
non-dot    = %x20-22 / %x24 / %x26-2D / %x30-39 / %x3B-3E
           / %x40-5B / %x5D-7E / %x80-10FFFF
                    ; leaves out U+0000-001F and U+007F (rule 3),
                    ; "\" (4), ":" (5), "%" "?" "#" (6), "/" and "."
```

The grammar says whether a path is safe, not which rule an unsafe one
breaks first: the order, and the outcome a verifying reader reports, are
the page's. So are the advice to writers that the grammar leaves out on
purpose, since a reader still accepts such a path: write NFC, and avoid
names a common file system refuses or alters.

**A prefixed reference** ("The `assets/` prefix"): a safe path whose
first segment is `assets`, compared byte for byte, so `Assets/x.png` is
not one. A reader still resolves it; a verifying reader reports it.

```abnf
prefixed-asset-path = %s"assets" *( "/" segment )
```

**A digest** ("Hash-named files"): 64 lowercase hexadecimal characters,
no prefix. A mesh's `sha256` is one; so, *proposed*
([rfcs/string-forms.md](rfcs/string-forms.md)), are `package.json`'s
`world_sha256` and `log_sha256` ([the package](package.md),
"`package.json`").

```abnf
digest = 64lower-hex
```

**A hash-named reference** ("Recognition"): no `/`, and the part before
the first `.` is a digest. It promises those 64 characters as its file's
digest; whether the file keeps the promise is "Verifying", not syntax.
Every other reference is a readable name.

```abnf
hash-named-reference = digest [ "." *not-slash ]
```

**A stored name** ("The name"): what a writer names a hash-named copy —
the digest, then `.` and an extension of ASCII letters and digits,
lowercased; or the bare digest. Which extension a source's name gives is
the page's rule, beyond this one. Every stored name is also a safe path
and a hash-named reference.

```abnf
stored-name = digest [ "." 1*( lower-alpha / DIGIT ) ]
```

**A claimed digest an authority MAY normalise** ("Verifying"): a digest
written in either case, with or without the lowercase `sha256:` prefix.
Its normal form is the bare digest in lower case.

```abnf
claimed-digest = [ %s"sha256:" ] 64HEXDIG
```

## The session log

From [the session log](session.md).

**A synthesized entry id** ("Entry identity, forks and branches"): what a
reader calls an entry of a log with no ids, counting lines from 0.
`line-0`, `line-12`.

```abnf
synthesized-entry-id = %s"line-" decimal
```

**An entry id computed from content**, *proposed*
([rfcs/string-forms.md](rfcs/string-forms.md)) in the same section:
`sha256:` and the digest of the entry's canonical serialization. Whether
the digest is that entry's is beyond the grammar. An entry id written
some other way (`e12`) has no form of its own.

```abnf
content-entry-id = %s"sha256:" digest
```

**A linear log's snapshot** ("Snapshots"): `snapshots/rev-<N>.json`, at
revision `N`. The `snapshots/entry-<id>.json` form has no rule here: how
an id that a file name cannot hold is written is open
([rfcs/string-forms.md](rfcs/string-forms.md)).

```abnf
snapshot-rev-path = %s"snapshots/rev-" decimal %s".json"
```

**A name a merge gave** ("The merge rules, exactly", 3): a spawn whose
name was taken is renamed `<name>-<n>`, `n` counting from 2. That it is
the first unused `n` is the page's rule, beyond this one.

```abnf
merged-name = *any-char "-" merge-n
merge-n     = %x32-39 / %x31-39 1*DIGIT   ; 2 or more
```

## Extensions

From [profiles and extensions](profiles.md), "Extensions", *proposed*
([rfcs/string-forms.md](rfcs/string-forms.md)): an extension's name is
`ext-` and one or more lowercase ASCII letters, digits and hyphens, and
its version in [the registry](extensions/registry.json) is three
integers joined by dots. Whether the registry names it is Strict Mode's
question, not the grammar's.

```abnf
extension-name    = %s"ext-" 1*( lower-alpha / DIGIT / "-" )
extension-version = decimal "." decimal "." decimal
```

## `ext-h3`

From [the geo frame extension](extensions/h3.md), "What it adds", and
its schema's `Cell` and `Body`, which pin them as patterns. A cell is
H3's 15-digit lowercase hexadecimal index; that it is a valid H3 index
and encodes the stated `resolution` is beyond the grammar. A body is a
lowercase identifier (`earth`).

```abnf
h3-cell = 15lower-hex
h3-body = lower-alpha *( lower-alpha / DIGIT / "-" )
```

## `ext-game`

From [the game extension](extensions/game.md), proposed. Chess moves
name squares, `a1` to `h8` ("`chess`, version 1", "Cells"); a Go move's
`notation` on a `size` board is the SGF coordinate, two lowercase
letters, column then row ("`go`, version 1", "Cells"). A letter past the
board's `size` is refused by the rule set, not by the grammar. The page
defers the other strings it names to their own standards — a move's
standard algebraic notation and a FEN position to the PGN and FEN
specifications — and this page does not restate them.

```abnf
chess-square = %x61-68 %x31-38     ; a-h, then 1-8
go-point     = 2lower-alpha        ; column, then row
```

## Conditions and new string forms

Two rules keep this page short ([CONTRIBUTING](../CONTRIBUTING.md)):

- **Conditions are data.** When the format or an extension needs a
  condition, a comparison or another small piece of logic — a dialogue
  choice that needs an item, a trigger that waits for a score, a rule of
  a game — you write it as JSON structure that the schema describes and
  Strict Mode can check key by key, not as a string with a syntax of its
  own. Every reference reads JSON already; a string syntax needs a parser
  in each of the five references, and a grammar to keep them equal.
- **A string form brings its grammar.** A change that does give a
  string a syntax of its own MUST add its rule to this page, its accept
  and reject cases to `conformance/grammar/`, and a reference that runs
  them, in the same pull request.

## Forms with no rule here

These strings have a syntax the pages leave open, in whole or in part,
and the grammar does not settle it by writing a rule;
[rfcs/string-forms.md](rfcs/string-forms.md) records each question and a
recommendation: the dotted keys of the state document and which dot
separates a map's name from the key under it; the case rule for op
kinds; an entry id's characters and the snapshot named after it; a tool
op's `result_hash`; ref and branch names; entity names. A name is free
text unless a page gives it a form.
