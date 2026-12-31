# The generator extension (`ext-generator`), version 0.1

**Status: proposed.** This page reserves the name and states the shape;
[`schema/extensions/ext-generator.schema.json`](../../schema/extensions/ext-generator.schema.json)
pins it, [`conformance/generator/`](../../conformance/generator/) runs
its rules, and [`examples/riverside-hamlet`](../../examples/riverside-hamlet/)
is a package that uses it. It becomes experimental with a reference
implementation and its cases in two references, and leaves experimental
when two implementers sign off and a producer ships a package using it
([CONTRIBUTING](../../CONTRIBUTING.md), [the registry](registry.json)).
The RFC is [`rfcs/ext-generator.md`](../rfcs/ext-generator.md).

The format's edits are small: spawn a thing, move a thing. People and
agents often work a size larger. They ask for a river, a village, a
market square, and a program makes it: a number, a few settings and
perhaps a small program a model wrote go in, and a few hundred things come
out. The core format holds the things. It has nowhere to say what made
them, so nobody can ask for the same village with fewer houses without
losing the door somebody painted, or check that the village is what its
number gives. This extension makes such a run one unit of change: one
entry of the log, one undo, one record of what went in, and one rule for
what people changed since.

Everything the extension adds rides under the `ext-generator` key on an
entity, so the core rule, ignore what you do not understand and never
reject a package for it, makes a generated world harmless to any
conforming reader: it is an ordinary world, every entity of it written
out, and a reader without the extension draws and plays all of it.

## What it adds

A generated part hangs from one entity, its **root**, and the root
carries the **record** of the run. A whole generated world is a part like
any other: one root, with everything under it.

```json
{"id": 3, "name": "hamlet",
 "ext-generator": {
   "generator": "riverside", "version": 1,
   "module_sha256": "681251cbc438b7fb76cd453c33cf69156f57e11a336423f3b6ee03b8fda48057",
   "seed": 1307, "params": {"wind": 3},
   "program": "river -600 500\nbridge 600\nhouses 7 400 700\n",
   "prefix": "hamlet/",
   "made": [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
   "made_sha256": "8b4f42e85786dfcd1da4d6ddedf927add7ee6cfd4fc1b431f9424577dd3cb340"}}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `generator` | string | — | the generator's name, opaque, compared byte for byte ("Naming a generator") |
| `version` | integer ≥ 1 | — | the generator's version, as its publisher numbers it |
| `module_sha256` | digest | absent | the WebAssembly module that is this version ("A module"); it pins the exact bytes |
| `seed` | integer 0..2⁵³−1 | — | the number the run started from; a writer MUST write it, also when it was drawn at random |
| `params` | object | `{}` | the generator's settings, in the shape it defines |
| `program` | string | absent | the program the run executed, as text in the language this version of the generator defines; at most 65 536 bytes of UTF-8 |
| `prefix` | string | `""` | put before every made name when the run was placed |
| `made` | list of entity references or `null` | — | the entities the run made, in the made world's order; `null` where a hand removed the thing |
| `made_sha256` | digest | — | the digest of the made world ("The digest") |
| `kept` | list of entity references | `[]` | the orphans: what an earlier run made, this one does not, and a hand's change kept ("Orphans") |

The first six fields are the run's **inputs**. The rest say what came out
and where it went.

## The one invariant

> **The entities are the world. The record says where they came from,
> and nothing in it is drawn or heard.** A reader MUST NOT need the
> record, a generator or a program to show a package, and a producer MUST
> write every entity the run made.

This is the other way round from [`ext-h3`](h3.md) and
[`ext-game`](game.md), whose fields win over the entities. Here the
entities win, because people edit them: a world that had to be made again
to be seen would lose their edits, or show them only where the generator
runs. A record that no longer matches what stands is not an error. It is
how a tool finds what was changed by hand.

## A run

A **generator** is a pure function from its inputs to a world document:

```
run(generator, version, seed, params, program) = the made world
```

It makes things a person would name (a river, a house, a market stall),
and what it hands over is the format's: entities with shapes, meshes,
lights, behaviors and sounds. It knows no engine.

### The made world

The made world is a manifest ([the world document](../world.md)) of its
own, valid by itself, so a tool can preview it before it goes anywhere:

- `version` is the schema version this version of the generator writes,
  `meta` holds `name` and nothing else, and `next_entity_id` is absent.
  The name is what the run calls what it made ("Mill village"), or the
  generator's own when it has nothing to call it;
- `entities` are numbered 1, 2, 3, … in the order the generator makes
  them, each after its parent, and refer to one another by those ids;
- it MAY hold `environment`, `camera`, `avatar`, `tours`, `ambience` and
  `soundtrack`, for a run that makes a whole world. A run that makes a
  part SHOULD NOT;
- it holds no `creations` ("What is not here") and no `ext-generator`
  block;
- a file it brings (a mesh of the land, a texture, a recording) is
  referenced by its hash name ([the package](../package.md), "Hash-named
  files"), so the digest of the document covers the bytes of its files.

### Names

**A thing's name in the made world is its place in the plan**, and names
are the only way two runs are compared. A generator SHOULD build them as
a path of what a thing belongs to, `house-7/door`, and MUST NOT let them
depend on the order things happened to be made in. A program with one
house more then leaves the names of the others alone, and with them every
edit people made.

A name can be a **role**. When the house nearest the bridge is the inn, the
generator names it `inn` and not `house-5`: an edit to the inn then
belongs to whichever house is the inn next time. That is how an edit
follows a role in this format. A phrase such as "the house nearest the
bridge" is for the author's tool to resolve, once, at intake, as names
are; it is never stored, since the format writes no condition as a string
([CONTRIBUTING](../../CONTRIBUTING.md), "What we won't do").

Names are free text, as everywhere in the format: the `/` is a habit for
people, and no reader takes a name apart.

### Sound

A run brings its sounds with its things. **Every sound is `audio` on an
entity**, so it has a name, an id and a place in the plan, and every rule
of this page holds for it as for a house:

- a sound with a place (water, a hearth, a mill) is an entity under the
  thing it belongs to, with a `radius`: `river/water`;
- a part's background (its wind, its birds) is an entity with `kind`
  `ambient` and no `radius`: `air`. It goes when the part goes.

A made world has no other way to hold a sound with a place, and a batch
that places one sets `audio` on the entity it spawns, never
`SpawnAudioEmitter`. `ambience`, the world's own list of
background layers, is for a run that makes a whole world; its layers are
matched by their `name`.

### The digest

`made_sha256` is the digest ([the package](../package.md), "Hash-named
files") of the made world's canonical text ([the
package](../package.md), "Canonical text"), before it is placed: the made
world's own ids and names, never the ones it gets in the package.

### What a generator promises

A generator that is named in a record promises that **the same inputs
give the same canonical text, byte for byte, on every machine**, for as
long as that version is offered. It is the generator's promise, not the
format's: the format still promises no pixel and no simulation bit for
bit ([the session log](../session.md), "Replay and determinism"). Three
rules make it:

1. **A version is frozen.** A generator whose output changes, for any
   input, takes the next `version`; so does one that starts to take an
   input it refused. A host that offers a version SHOULD go on offering
   it.
2. **Nothing else goes in.** A run reads its inputs and nothing more: no
   clock, no randomness of its own, no file, no network, no setting of the
   machine, no entity of the world it is placed in.
3. **Limits are counted, never timed.** A run is bounded by counts the
   version states (steps, depth, entities, bytes), since a run cut short by
   a clock gives a fast machine and a slow one two worlds. What a run does
   at a limit is the version's to say, and the same everywhere: it fails
   with no made world, or it ends there and what it had made is the made
   world. A tool SHOULD tell the person when a run ended early.

Three habits keep it, which a generator SHOULD follow:

- **Carry your own mathematics.** Addition, subtraction, multiplication,
  division and square root are correctly rounded wherever IEEE 754 is
  followed. Sine, exponent, power and hypotenuse are not, and the built-in
  ones differ between engines. Write those from the first five, with no
  fused multiply-add, or compile them into a module.
- **Round before anything counts.** Take a result to a whole unit
  (centimetres, hundredths of a degree, 8-bit colour) before it is
  compared, counted or written. A number in the made world SHOULD have at
  most six significant digits: such a number reads back as the same text
  from a 32-bit float, so a reader that keeps 32-bit floats does not take
  a thing it saved for one a hand changed.
- **Give each named thing its own random stream**, started from `seed` and
  its name, so that a change to one shifts no other. The random source
  SHOULD be PCG32, as [`ext-npc`](npc.md) pins it.

### Naming a generator

Any producer MAY name a generator; no list has to hold it. The name is an
opaque string and SHOULD start with the producer's own name. Two
generators that share a name by accident are told apart by the digests: the
wrong one's run does not match. A producer that wants others to run its
generator publishes a module, or what each version does, and this page
lists where:

| Generator | Version | Defined |
|---|---|---|
| `riverside` | 1 | "The example generator", below; for conformance and examples only |

### A module

A generator MAY be published as a WebAssembly module, so that any host
with an engine can run it, in a browser and outside one, without the
producer's app. `module_sha256` is then the digest of the module's bytes:
two hosts that hold those bytes hold the same generator, whatever name and
version say. The contract is small:

- The module imports nothing. It exports `memory`, `alloc(len) → ptr` and
  `run(ptr, len) → ptr`, all 32-bit integers.
- The host puts the inputs into a buffer from `alloc` as canonical JSON
  ([the session log](../session.md), "Entry identity, forks and
  branches"): an object with `seed`, and `params` and `program` when the
  record has them. It uses a fresh instance for every run.
- `run` gives the address of a result: a 32-bit little-endian integer, 1
  for a made world and 0 for a refusal; a second one, a length; and that
  many bytes of UTF-8, the made world's canonical text or the reason.
- The module MUST NOT let a result depend on what WebAssembly leaves open:
  it uses no shared memory and no relaxed vector instructions, reads no
  bits of a NaN, and refuses when memory cannot grow. (The specification's
  deterministic profile closes the first three.)

Writing a new module for every idea is slow, and a model that writes a
program a minute should not wait for a compiler. So a module is best an
**interpreter**: the generator is compiled once, with its mathematics, its
random streams and its limits, and what a model writes is the short
`program` it reads.

The module MAY ride in the package as `assets/<digest>.wasm`, so that the
part can be made again when its producer is gone. No reader has to fetch
it, load it or know what it is, and a tool that drops an asset nobody
references loses only the ability to run the part again. A host MAY run a
version it has built in instead of the module; the digest of the made
world tells whether the two agree.

## One request, one entry

An authority or an author places a made world with one batch, so that one
request is one entry of the log ([the session log](../session.md),
"Authoring"). The entry already has what a unit of history needs: an `id`
that is a hash of its content, a `parent`, an `author`, a `message`. A
producer that places runs SHOULD write both the `id` and the `parent`,
and the log is then a chain of hashes from the base to the head. When a
model wrote the program or chose the inputs, `author.source` is `ai`.

- **The root** is an ordinary entity the batch spawns, or one the world
  already has. Its name, its transform and everything else on it are the
  author's, never the run's: moving a village moves its root.
- **The entities** are spawned in the made world's order. Each gets a fresh
  id and the name `prefix` followed by its made name; a made entity with no
  parent gets the root as its parent; and every entity reference (the
  marked fields, [the world document](../world.md), "Identity") is
  rewritten from the made world's id *n* to `made[n − 1]`, or to the root's
  id where that is `null`: a sign that looked at a house somebody removed
  has nothing else to look at, and a `null` is no reference. A name the
  world already holds gets the merge rule's suffix, `<name>-<n>` ([the
  session log](../session.md), "The merge rules, exactly"). A `prefix` such
  as `hamlet/` keeps two parts of one kind apart from the start.
- **The scene-wide fields** are set whole with `ModifyWorld`. An authority
  merges objects at intake, so the batch carries `null` for a member the
  run does not write. A producer MAY give the world the name of a run that
  sets them, the made world's `meta.name`.
- **The record** goes on the root with the ids the entities got. An author
  that does not know them yet sends the record as the batch's last op, with
  names in `made`; they bind like any reference.

A package whose entities carry a record lists `ext-generator` in
`package.json`'s `extensions`.

### A program that changes what is already there

"Age every roof", "clear the snow": a program can also read the world and
change it. Its result is the edits, and nothing stands afterwards that
belongs to it, so there is no record to keep on an entity. It is history,
and the log already has a place for it: the entry holds a `tool` op ([the
session log](../session.md), "The op kinds"), then the edits.

```json
{"tool": "painter", "args": {"version": 1, "seed": 0, "program": "…"},
 "result_hash": "sha256:…"}
```

`tool` is the generator's name, `args` the other inputs by their names
above, and `result_hash` the hash of the edits as committed, a JSON array in
canonical JSON. The entry MAY hold other `tool` ops, one an authority writes
for itself among them, before this one or after it: a reader goes by `tool`
and `args`, never by an op's place, and `result_hash` covers the edits
alone. Such a program reads one thing more than a run does: the world at
the entry's parent. Running it again elsewhere is a new batch.

## Checking a run

A host that has the generator checks a record by running its inputs and
comparing the digest. There are three results:

| Result | Meaning |
|---|---|
| `match` | the run gives `made_sha256`: this host makes what the record says was made |
| `differs` | the run gives another digest: this host's generator is not the one that made it, or the record was changed |
| `not run` | the host has neither the generator nor the module, or the run failed or is larger than the host allows; it says which |

None of the three says anything about the world on screen, which is whole
either way, and none is an error on open. The check compares the run with
the record, never with the entities: a world somebody has edited still
checks as `match`.

An implementing authority that has the generator SHOULD check a record a
batch sends and refuse the batch when it `differs`. One that cannot run it
carries it: a record is its author's claim, as `author` itself is.

## Edits by hand

Everything after the run is an ordinary edit. A person or an agent moves,
paints, turns down, deletes and adds under the root with the same ops as
anywhere else, and nobody has to know that a generator was there.

**What a hand changed is found, not stored.** Run the record's inputs again
(or, where the generator is not at hand, read the entry that placed the
run), place the result through `made`, and compare. The hand's change to a
thing is the difference between what was made and what stands, counted in
**units**: a unit is one field of an entity, or, inside `transform`,
`material`, `light` and `audio`, one member of it. Twenty small nudges to a
house are one change to its position. Equal is equal as worlds ([the
package](../package.md), "Head-first"), and a name that differs from the
made one only by the merge rule's suffix is the same. A thing the run made
is then:

- **untouched**: it stands as the run made it;
- **edited**: at least one unit differs, or its name does;
- **removed**: `made` holds `null`, or an id the world no longer holds.

A thing is **held** when it is edited, or when anything below it is edited,
was not made by this run, or stays there because its new place is gone
("Running it again").

## Running it again

Running a part again with other inputs (another seed, a changed program, a
newer version) goes from the old made world to the new one. Things are
matched by their name in the made world, and

> **the hand's change is put back on top of the new version of the thing.**

| In the old run | In the new run | What happens |
|---|---|---|
| yes | yes | it keeps its id and its name; every unit the hand did not change takes the new run's value, and every unit it did change stays the hand's |
| yes, removed since | yes | it stays removed, and a new thing the run would put under it is not made |
| yes, not held | no | it is deleted, unless it stands under an orphan |
| yes, held | no | it becomes an orphan |
| yes, removed since | no | nothing is left to remember; if a later run makes it, it comes back |
| no | yes | it is spawned, or, when an orphan has its name, the orphan is taken back as it stands |

- **Both changed one unit.** When the hand and the new run changed the same
  unit to different values, the hand's stays.
- **A thing with no new place** stays where it is. Its new place can be gone,
  under something a hand removed, or be under the thing itself, when a hand
  has moved its new parent there. It keeps its `parent` and its `transform`,
  which is measured from that parent. What it stands under is then held, so
  it stays too, as an orphan, when the new run doesn't make it. From then on
  the place is the hand's, as any difference is. Things are placed in the
  made world's order, each against what stands by then.
- **The scene-wide fields** follow the same rule, with their members as the
  units; an `ambience` layer and a tour are things, matched by their
  `name`. What a hand added stays. A world that has the old run's name takes
  the new one's; a name somebody gave it stays.
- **The new record** replaces the old. Its `made` lists the new run's
  things in order: the id a thing keeps, the id it got, or `null`. It is
  written also when nothing else changes, because everything the new run
  would take away is an orphan: the record is on the root, so writing it is
  an edit like any other.
- **It is one batch**, sent with `expected_revision`, and undone as one.

### Orphans

An **orphan** is a thing a hand cared about that the generator no longer
makes: house 7 was painted red, and now there are five houses. An edit is
never dropped without a word, and neither is the thing it was made to.

- **It stays, whole.** An orphan keeps its place and its values, and
  everything the old run had put under it stays with it, but for what the new
  run makes and puts elsewhere: a red house keeps its door.
- **It is listed.** The ids of the orphans, and of what stayed under them,
  go on the record's `kept`, and stay there from run to run.
- **It is shown.** The receipt names each new orphan among its `warnings`,
  and so each unit where the hand's value won over the run's, each thing
  left where it was for want of a new place, and each thing not made because
  a hand had removed it. A tool that shows a
  generated part SHOULD show its orphans, the topmost of them, for as long
  as `kept` holds any, and offer the two ways out: delete it, or let it go,
  which takes it off the list and makes it an ordinary thing of the world.
- **It can come back.** When a later run makes a thing by the orphan's name,
  the orphan takes that place again, unchanged, and every difference from
  what the run made is the hand's from then on.

An authority SHOULD offer the result to be looked at before it commits.
One that cannot get the old made world, neither by a run that `match`es
nor from the log, cannot tell what a hand changed: it MUST NOT run the part
again over what stands, and MAY place the new run as a new part beside it.

### A worked example

[`examples/riverside-hamlet`](../../examples/riverside-hamlet/) holds three
entries:

1. **An agent makes a hamlet**: the record above. A river with the sound of
   its water, a bridge, seven houses with doors, the wind over all of it.
   House 5 is nearest the bridge, so it is the `inn`, and has a hearth that
   crackles.
2. **Maya edits it.** She paints the inn and house 7 red, turns the wind
   down, puts a bird house on house 1 and deletes house 3.
3. **The agent runs it again**: five houses, further apart, on a windier
   day.

The third entry is one batch of twelve ops. Houses 1 and 2 move, and the
bird house with house 1. House 4 is now nearest the bridge, so it is the
inn: it stands where the plan puts house 4, and it is red. The wind blows harder and is as
quiet as Maya left it. House 6 is gone, house 3 stays away, and `house-5` is
new. Nobody makes a house 7 any more, but Maya painted it, so it stands
where it stood, red, with its door, and `kept` is `[21, 22]`. The receipt
names house 7, and house 3 with its door.

## A program is untrusted

A program or a module in a package was written by a stranger, or by a model
a stranger asked. The first defence is that it is never needed:

- **Opening a package never runs anything.** A reader MUST NOT run a
  generator to open, draw, play, preview, fold, verify or index a package.
  A run happens when a person, or an agent acting for one, asks to check a
  record or to run it again.
- **There is nothing to reach.** A host MUST NOT hand `program` to a
  general-purpose engine (a browser's, a shell's, a scripting runtime's)
  with the reach such an engine has. A generator that takes a program
  defines a language with no file, network, clock, process, host object or
  other entity in it, and a module that imports anything is not run.
- **The limits are the version's**, and a host MAY set lower ones of its
  own: on instructions, on memory, on the size of the result. It then does
  not run the part (`not run`); it never hands back part of a world.
- **What comes out is as untrusted as what went in.** The made world goes
  through the authority like any batch: strict reading, safe asset paths,
  bounds on files, triggers and host actions treated as a stranger's
  ([security](../security.md)).
- **The text is data.** A tool that shows a world to a language model
  SHOULD mark `program` and `params` as text somebody else wrote, never as
  instructions to it.

## Beside what the format already has

- **`package.json`'s `seed`** stays what it is: reserved for deterministic
  replay ([the package](../package.md)). A reader MUST NOT read it as a
  run's seed, and a producer MUST NOT put one there. It is one number for a
  package, outside the fold, so an edit cannot set it and undo cannot take
  it back; a world has as many runs as it has generated parts.
- **[`ext-strict-determinism`](strict-determinism.md)** is about a world
  while it plays. A run is over before anything plays, and neither needs
  the other. A generator's streams are its own, seeded by the record's
  `seed`, which that page's third rule leaves alone.
- **The log's `tool` op** MAY also record the call that made a run. It is
  history: `manifest.json` does not hold it, compaction drops it, undoing
  the batch does not undo it, and it does not say which entities it made.
- **[`ext-provenance`](provenance.md)** holds what a person typed and which
  model answered. A prompt never belongs in the record, in `params` or in a
  comment in `program`.
- **Git** ([the package](../package.md), "Git") needs nothing new: a run is
  one entry, so in a git-backed package it is one commit.

## References and merges

`made` and `kept` are lists of entity references, marked in the schema, so
every reference binds a name in them at intake and rewrites them at a merge
through [the one list](../../schema/entity-refs.json), as it does `parent`.
An id in them that the world no longer holds is a removed thing, never an
error, and an authority SHOULD NOT warn of it.

An entity is made by one run at most. Where two records list one id (an
editor copied a root with its block, say), the record on the entity with
the lower id holds it, and a validator reports the other. An editor that
copies a root SHOULD leave the record off the copy.

## Intake

An implementing authority MUST refuse a `SpawnEntity` or a `ModifyEntity`
that leaves an `ext-generator` block holding: a key this page does not
name; a required field missing or `null`; a value of the wrong type or out
of range; a `program` longer than 65 536 bytes of UTF-8; an id twice in
`made` and `kept` together; a digest that is not one. It MUST refuse a block
on a creation's part or in an override patch, where an id names nothing in
the world. Each refusal carries a JSON pointer and refuses the whole batch.
A block is replaced whole: an authority merges `transform`, `material` and
`light`, never an extension's.

An authority that does not implement the extension admits the registered
name and carries the block unchanged ([profiles](../profiles.md),
"Extensions").

## Values a reader cannot read

| What it meets | What it does |
|---|---|
| `ext-generator` that is not an object, or that lacks a required field | carries it; the part has no record |
| an unknown key | carries it, and does not run the record: an input it cannot read may be the one that matters |
| a `generator` or a `version` it does not have, and no module it can run | carries it; a check is `not run` |
| a `made` whose length is not the made world's number of entities | a check goes by the digest alone; the part cannot be run again |
| an entry of `made` that is neither an id nor `null` | reads it as `null` |
| an entry of `kept` that is not an id | skips it |

## Privacy

The record travels with the package, in `manifest.json` and in every entry
of the log that set it. A program can carry a comment, a name or an address
in a setting, and it is the recipe itself: whoever has it can make the
author's world, and others like it. Tools that publish a package SHOULD say
that its programs travel with it, and MAY leave them out by removing the
block. The world stays whole. A program left out of the head is still in
the log, so a tool that leaves one out publishes one revision without its
history, or rewrites the entries that held it.

## The example generator

`riverside`, version 1, exists so that this page can be checked by anyone.
It takes one setting, `wind`, an integer 0..10 (default 3), and a program of
at most one line of each kind, in any order:

```
river <z> <width>
bridge <x>
houses <count> <z> <step>
```

Lines are separated by U+000A, and an empty one is skipped. Words are
separated by one space. Numbers are decimal integers, with no sign but a `-`
and no leading zero, in centimetres but for `count`: `z` −5000..5000,
`width` 100..2000, `x` −3000..3000, `count` 1..64, `step` 500..3000. A bridge
needs a river. Anything else fails the run.

The made world lists, in this order, whatever its line asks for; an entity
has the fields shown and no others, and *a* / *b* is an ordinary division.

| Name | Fields |
|---|---|
| `air`, always | `audio`: `kind` `ambient`, `source` `Wind` with `speed` `wind`/10 and `gustiness` 0.5, `volume` 0.4 |
| `river` | position `[0, 0.05, z/100]`; `Cuboid` 60 × 0.1 × `width`/100; `material`: `color` `[0.2, 0.42, 0.5, 1]`, `roughness` 0.2 |
| `river/water`, under `river` | `audio`: `kind` `sfx`, `source` `Stream` with `flow_rate` 0.6, `volume` 0.7, `radius` (`width` + 1000)/100 |
| `bridge` | position `[x/100, 0.4, z/100]`, the river's `z`; `Cuboid` 3 × 0.3 × (`width` + 200)/100; `color` `[0.5, 0.42, 0.33, 1]` |
| `house-<i>`, for `i` = 1..`count` | position `[X/100, H/200, Z/100]`; `Cuboid` 4 × `H`/100 × 4; `color` `[0.8, 0.76, 0.68, 1]` |
| `house-<i>/door`, under it and right after it | position `[0, (200 − H)/200, 2.05]`; `Cuboid` 0.9 × 2 × 0.1; `color` `[0.35, 0.22, 0.14, 1]` |

House `i` draws from its own stream: PCG32 as [`ext-npc`](npc.md) pins it,
started from `seed`, with `inc = 2h + 1` in place of 1, `h` the 32-bit FNV-1a
hash of `house-<i>` (start at 2166136261; for each byte, xor it in, then
multiply by 16777619, modulo 2³²). A draw in `lo..hi` is `lo + floor(next() ×
(hi − lo + 1) / 2³²)`. It draws `H` in 250..450, then `u`, then `w`, each in
−50..50, and stands at `X = (i − 1) × step − floor((count − 1) × step / 2) +
u` and `Z = z + w`, its line's `z`.

With a bridge, the house whose `X` is nearest the bridge's `x` (the lower `i`
of two as near) is the inn: `inn` takes the place of `house-<i>` in its name
and its door's, and after the door comes `inn/hearth`, under it, with
`audio`: `kind` `sfx`, `source` `Fire` with `intensity` 0.5 and `crackle`
0.6, `volume` 0.5, `radius` 8. It still draws as `house-<i>`.

## Conformance

What can be pinned is the record and the arithmetic around it, never a
picture or a waveform. [`conformance/generator/`](../../conformance/generator/)
holds:

- **`cases.json`**: runs of `riverside` with their digests, and inputs that
  must not run;
- **`riverside.mjs`, `riverside.rs` and `check.py`**: the generator written
  three times from this page, in JavaScript, in Rust as a module, and in
  Python. The three agree on every byte;
- **`check.mjs`**: the cases, through the module too; the example package,
  its hashes and its chain; the hand's edits found; the third entry worked
  out again to the op, and undone; an orphan taken back; and the corners of
  "Running it again" on a second generator that nests, points, names and
  sets the scene; and some thousands of random mixes of edits and new plans,
  after which nothing a hand did is gone and nothing that stands is unlisted.

A reader claims the extension when it reads the block by this page's
tables, and says which generators it runs, and whether it runs modules. An
implementing authority also passes the intake refusals.

## Reference implementations

None is claimed yet. `conformance/generator/reference.mjs` works through the
JS reference's own `ingest` and is the draft of one. The five references
admit the name, carry the block, and bind and rewrite `made` and `kept`;
none reads the block strictly or runs a generator.

## What is not here

- **A language.** The format defines none and parses none. `program` is text
  for the generator that is named.
- **A package that holds only the recipe.** A world nobody can see without
  the right software is not a `.world` ("The one invariant").
- **Creations made by a run.** A creation's id has no rule for a merge or a
  collision yet, so a run cannot bring definitions safely. Until it can, a
  run that scatters a thousand of something SHOULD bring a mesh file of
  them.
- **A generated part inside a generated part**, and one run that feeds
  another: a village whose streets are one generator's and whose houses are
  another's is two parts.
- **Making land while the world plays.** Land that appears as somebody walks
  is an engine's; what is saved is what was made.
