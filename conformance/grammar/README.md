# The string forms

`cases.json` holds, for each entry rule of the grammar in
[`spec/grammar.md`](../../spec/grammar.md), strings that MUST match it
and strings that MUST NOT, each with its reason. The grammar restates in
ABNF the string syntaxes the spec pages state — asset paths, digests,
hash-named files, synthesized entry ids, state keys, extension names, H3
cells, chess squares — and these cases pin what it says, so that any parser of those
strings can be checked against them. A case is here only when the cited
page or schema settles its verdict; a string the spec leaves open stays
out ([`spec/rfcs/string-forms.md`](../../spec/rfcs/string-forms.md)).

It is implementation-neutral: for each rule in `rules`, run every
`match` string and every `no_match` string through whatever decides that
form, and expect a match for the first and none for the second. The
strings are JSON strings: the rules range over their code points after
decoding, so the empty string, a trailing space, a control character and
an astral character are ordinary cases. `cites` names the page and
section that own the rule, and `status` is the status of the sentence it
restates: a `proposed` rule's cases hold once its page's proposal does.
No case holds an unpaired surrogate, which some JSON readers refuse.

Real strings are not copied here, where they would go stale: the JS
runner collects, each time it runs, every asset reference, mesh digest,
`world_sha256` and `log_sha256`, extension name and version, H3 cell and
body, `line-<n>` or `sha256:` entry id, `rev-<N>` snapshot, merged
name, declared state field and key a `state` op writes in `conformance/`, `examples/` and the
[registry](../../spec/extensions/registry.json), and checks each against
its rule. Chess squares and Go points have no real string yet.

The asset rules are pinned by
[`asset-addressing/cases.json`](../asset-addressing/cases.json) first;
the cases here add only what that suite lacks (each boundary of each
character range, upper case, the empty string). The JS runner checks that
the grammar agrees with that suite on every case that is a question of
syntax: whether a path is safe or prefixed, whether a sha256 is a digest
or can be normalised to one, whether a name is hash-named, and the form
of every stored name. Which rule an unsafe path breaks first, which name
a source maps to and every comparison with a digest or with bytes are
not syntax, and stay that suite's.

Runners:

- `js/test/grammar.test.mjs` runs the grammar itself: it reads the
  `abnf` blocks of `spec/grammar.md` in page order, parses them with a
  small ABNF interpreter written for the tests
  (`js/test/abnf.mjs`, tested on its own in `js/test/abnf.test.mjs`),
  checks that they are one self-contained rulelist whose unused rules are
  exactly entry rules with cases here, and runs every case, the asset
  suite's syntax cases and the real strings. It also runs the `h3-cell`
  cases through the JS reference's `ext-h3` reader (`frameOf`) and checks
  that `computeEntryId` and `buildHistory` write `content-entry-id` and
  `synthesized-entry-id`.
- `rust/tests/string_forms.rs` runs the asset forms through the Rust
  reference's own functions: `asset-path` through `check_asset_path`,
  `prefixed-asset-path` through `check_reference`, `digest` through
  `is_digest`, `hash-named-reference` through `content_address` and
  `claimed-digest` through `normalize_digest`.
- `python/tests/test_string_forms.py` runs `extension-name` through the
  Python reference's op classifier, which recognises an extension op by
  its name as the JS, Swift and Kotlin readers do.

A change that gives a string a syntax of its own adds its rule to the
grammar, its cases here and a reference that runs them, in the same pull
request ([`CONTRIBUTING.md`](../../CONTRIBUTING.md)). A string written in
a notation another standard defines (FEN, PGN, ABC music notation, an
SPDX identifier) names that standard on its own page and has cases here
only when a reference of this format has to parse it.
