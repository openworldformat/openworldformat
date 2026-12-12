# Contributing

## The process

Changes to the specification are RFCs, in the spirit the format's
lineage already uses:

1. Open a pull request with the change and a `spec/rfcs/` note stating
   the problem, the alternatives and the cost.
2. Changes that alter what a conforming renderer draws require new or
   changed conformance cases in the same PR — no spec change without a
   test that pins it.
3. Changes to the data model land in the JSON Schema in the same PR,
   and bump the schema version per the [versioning policy](spec/versioning.md).
4. A change that gives a string a syntax of its own — a path, a name,
   an id with a form — adds its rule to the grammar in
   [`spec/grammar.md`](spec/grammar.md), its accept and reject cases to
   `conformance/grammar/`, and a reference that runs them, in the same
   PR. A string written in a notation another standard defines (FEN,
   PGN, ABC music notation, an SPDX identifier, a language tag) names
   that standard, and its version where it has one, on its own page,
   and brings no rule here; it gets a rule and cases only when a
   reference of this format has to parse it.
5. Two implementers' sign-off (currently: the reference fold
   implementation in `js/`, and a renderer) before merge.

Schema-first: `schema/world.schema.json` is generated from the
reference types, not hand-edited. Conformance-first: behavior is what
the worlds in `conformance/` render to. The prose explains; the files
decide.

## Repository conventions

- Conventional commits (`feat:`, `fix:`, `docs:`, `spec:`), no
  Co-Authored-By trailers.
- `npm test` and `npm run build:types` (the strict JSDoc typecheck) in
  `js/` after `npm ci`, `python -m unittest discover -s tests -t .` in
  `python/`, and `zola build` in `website/` must pass; CI runs all
  three.
- Spec prose is English, second person, and states rules with
  MUST / SHOULD / MAY.

## Governance

The format is stewarded in this repository, independently of any
producer. The reference producers (the LocalGPT apps) hold no special
merge authority beyond being implementers. A formal governance body and
a spec-text license split (CC-BY 4.0 for prose, Apache-2.0 for code)
are planned before 1.0; until then, the maintainer listed in the repo
settings is the tiebreaker of last resort.

## What we won't do

- Add a feature with one implementer and no second user. The lineage's
  rule — add things when a second app needs them — is why the core
  stayed small.
- Promise bit-exact cross-engine replay. Semantic replay is the
  contract.
- Write a condition as a string. When the format or an extension needs
  a condition, a comparison or another small piece of logic — a
  dialogue choice that needs an item, a trigger that waits for a score,
  a rule of a game — it is JSON structure the schema describes and
  Strict Mode checks key by key, never a string a reader has to parse,
  whether its syntax is the format's own or borrowed from an expression
  language (a query filter, JSONPath, CEL, a regular expression). Every
  reference reads JSON already; a string syntax needs a parser in each
  of the five references and a grammar to keep them equal.
- Put core semantics in any must-ignore channel. If it matters, it has
  a schema field and a conformance world.
