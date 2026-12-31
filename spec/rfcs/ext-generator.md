# RFC: The run as a unit of change (`ext-generator`)

**Status:** draft (2026-12-31), its decisions not taken. The page it
proposes is [`spec/extensions/generator.md`](../extensions/generator.md),
version 0.1; this note states the problem, the alternatives and the cost,
per [CONTRIBUTING](../../CONTRIBUTING.md), and lists eleven decisions for the
maintainer under "The decisions", each with its options and a
recommendation. The page is written as if every recommendation were taken.

In short: a river, a village or a market square made by a program becomes
one unit of change. It is one entry of the log. The entity it hangs from
carries a record of the run: which generator and version, the seed, the
settings, the small program, the ids of what it made, and one digest.
**The things it made are ordinary entities, sounds included, and they stay
the world.** A tool that has the generator can check that the number gives
this world, and can run it again from another number or program: what
people changed is put back on top, and what they changed on a thing that is
no longer made stays and is listed. A reader that has never heard of any of
this draws and plays the same world as everybody else.

## The problem

The format's ops are the size of a thing: spawn it, move it, delete it. A
request is often the size of a place. A person says what they want; a model
writes some settings and a program of a few dozen lines; a generator turns
those and a number into a few hundred entities. The format is where the
result should live, because after that it is an ordinary world: somebody
moves a door, an agent adds a lamp, a room full of people walks through it.
Four things are lost on the way in.

1. **The size of the change.** The log shows three hundred spawns. That
   they were one village, asked for once, is in nobody's file.
2. **Where it came from.** The number and the program are the small,
   readable form of the place, a few kilobytes against a few hundred. Once
   the entities are written nothing says which program they came from.
3. **Another one like it.** "The same village, with fewer houses" is the
   first thing people ask. Without the record the only way is a new
   village, and everything changed by hand is gone.
4. **Whether it is true.** A producer that promises the same world for the
   same number has nowhere to write the number so that somebody else can
   check it.

LocalGPT, the format's first producer, already makes places this way
without a model: Gen builds land and planting from settings and a seed into
mesh files, and Verse places a song's props from a recipe and a seed.

### What the format holds today

| Where | What | Why it is not enough |
|---|---|---|
| the log's entry | a content-hash `id`, a `parent`, an `author` with its `source`, a `message` ([the session log](../session.md)) | it is enough: the unit of history is there, and this RFC adds nothing to it |
| the log's `tool` op | the call, its `args`, a `result_hash`, beside the edits it caused | the nearest thing to a record, and kept for a program that changes what is already there. But it is history: the head does not hold it, compaction drops it, undo leaves it standing, and it does not say which entities it made |
| `package.json`'s `seed` | one number, "reserved for deterministic replay" ([the package](../package.md)) | about playing a world, not making it; one a package; outside the fold, so no edit sets it and no undo restores it |
| [`ext-provenance`](../extensions/provenance.md) | prompt, model, duration, on `meta` | who was asked and what was typed. It cannot make anything again |
| [`ext-strict-determinism`](../extensions/strict-determinism.md) | a promise about simulation | a run is over before the simulation starts |
| `seed` in [`ext-npc`](../extensions/npc.md), [`ext-crowd`](../extensions/crowd.md), [`ext-game`](../extensions/game.md) | the seed of one closed formula each page states | the precedent for a seed in the document, for formulas the format itself writes down |

Nothing holds a program, and nothing ties a run to what it made.

## The objection to answer first

[The game extension's RFC](ext-game.md) turned down **code in the
package**, and gave four reasons: the format ships no runtime; must-ignore
has no meaning for code, since "a reader either runs it or has nothing";
five references would each need a sandbox; and a package that is a program
is neither AI-authorable nor safe to open. This RFC puts a program in a
package, and lets a module ride along, so it owes each of them an answer.

- **A reader that does not run it has everything.** The rules of a game are
  needed to play it. A record is needed for nothing: the entities are all
  there. Must-ignore works as it does for any extension.
- **No reference runs anything.** The format defines no language and ships
  no runtime. A reference carries the text, as it carries a dialogue line,
  and the module, as it carries a file it does not know.
- **Opening stays safe**, because opening never runs it, and the page says
  so with a MUST NOT. A run happens when a person asks for one, in a host
  that chose to offer it.
- **It is more AI-authorable, not less.** The program is what the model
  wrote in the first place.

The objection still holds against anything that would make the program
necessary, and decision 2 is where that line is drawn. The rule in
CONTRIBUTING that a condition is never written as a string holds too: no
reader parses `program`, and nothing in a world's behaviour depends on it.

If the answer is not convincing, there is a smaller form that needs none:
leave `program` and `module_sha256` out of version 0.1 and keep the rest. A
record would then name a generator, a version, a seed and settings, a
program would be the producer's own affair behind a setting, and everything
about edits and orphans would stand unchanged.

## The decisions

### The three that shape it

1. **Where a run is recorded.**
   - (a) In `package.json`, beside `seed`. One a package, no undo, no merge,
     and a part of a world cannot have one.
   - (b) In the log only, as a new op or inside `tool`. The number and the
     batch it made sit together, which is right; but a viewer of the head, a
     compacted package and an exported revision all lose it. LocalGPT's own
     draft of these rules keeps the record there until the format has the
     key, and shows the rest of the price: the record has to name its root;
     which run stands is found by walking the path and leaving out what was
     undone since; and a run that changes nothing but its record has no edit
     to ride on, so it writes one that changes nothing.
   - (c) On `meta`. In the head, but one a world, and `meta` is replaced
     whole, so two people's edits to it collide.
   - (d) **On the entity the part hangs from.** In the head and in the fold;
     undone, merged and deleted with the part; as many as there are parts;
     and written by the same batch as the entities, so (b)'s virtue is kept:
     one request is one entry that holds both.
   - **Recommended: (d).**

2. **Whether the package always holds what was made.**
   - (a) **Always.** A few hundred kilobytes where a few would do, and every
     reader shows the world.
   - (b) A package MAY hold only the record. Tiny to share, and blank in
     every reader that lacks the generator: the case the game RFC turned
     down.
   - **Recommended: (a).** A producer that wants to share a world as a short
     code can go on doing so in its own app; the code is not a `.world`.

3. **What happens to edits when a part is run again.**
   - (a) A thing somebody touched stays exactly as it stands. The most
     predictable, and wrong for the common case: a house painted red would
     stand where it was while the village moves on around it, a road through
     its kitchen.
   - (b) **The edit is put back on top of the new version**, counted in the
     units the authority already merges in: a field, or a member of
     `transform`, `material`, `light` and `audio`. The red house moves with
     the plan and stays red; where both changed one unit the hand wins, and
     the receipt says so. It can make a mixture nobody asked for: a stone
     lifted by hand keeps its height while the run makes it half as tall.
   - (c) The new run wins, and the receipt lists what was lost.
   - **Recommended: (b).** It is what a rebase is to people who know Git, and
     what "I painted the inn red" means to people who do not. The mixtures
     are rare, visible and one undo away.

### Pinning, and who may name what

4. **How a version is pinned.**
   - (a) By a name and a number, on the publisher's word that a version never
     changes.
   - (b) By the hash of the generator's bytes alone. Exact; but a generator
     built into an app has no bytes that mean the same on two machines, and a
     hash tells a person nothing.
   - (c) **Both: a name and a version always, and the hash of a module where
     there is one.** The digest of the made world checks either.
   - **Recommended: (c).**

5. **What a published generator is.**
   - (a) A description, to be written again by whoever wants it. Fair for an
     example of thirty lines, hopeless for a real one.
   - (b) Source in some scripting language. Quick to write, and each host
     needs that language's engine, with its own mathematics and its own idea
     of a limit.
   - (c) **A WebAssembly module behind a three-function contract**, with no
     imports. The same bytes run in a browser and outside one; what is
     compiled in, mathematics included, is the same everywhere; and with
     nothing imported there is no clock, network or randomness to forbid.
     Compiling one is slow work for a model that writes many small ones.
     The page's answer is that a module is best an interpreter,
     compiled once, and what the model writes is the `program`, plain text.
   - **Recommended: (c)**, with (a) allowed for examples, and a host free to
     run its own build of a version.

6. **Whether the module may ride in the package.**
   - (a) **It MAY, as an asset named by its hash**, which nothing needs and
     any tool may drop. An old world can then be made again when its producer
     is gone.
   - (b) Never: only the hash. Smaller, a little safer, and an old world
     becomes a still picture on the day the module's last copy is lost.
   - **Recommended: (a).** The example's module is 122 KB.

7. **Which generators a package may name.**
   - (a) **Any.** The digests tell two of one name apart, and the page lists
     the ones published for others to run.
   - (b) Only those the page registers, as `ext-game` does for its rule sets.
     No producer could ship one without a change to this repository.
   - **Recommended: (a).** A rule set must be known to be useful to anybody; a
     generator need not be.

8. **How the program is carried.**
   - (a) **As text in the record**, at most 64 KiB. Every reference carries it
     today with no new rule: through the fold, undo, merges, exports and links
     that hold only a manifest.
   - (b) As a file in `assets/`, by hash. Tidier for a large program; but no
     existing tool knows the field, so an export or a clean-up would drop the
     file without a word, and unlike the module it is not to be had anywhere
     else.
   - **Recommended: (a).**

9. **Whether the program travels when a world is published.**
   - (a) **It travels, and tools SHOULD say so.** Making another from
     somebody's world is half of what the record is for.
   - (b) It is left out by default, as `ext-provenance`'s `prompt` is, and an
     author opts in.
   - **Recommended: (a).** A prompt is what a person typed, and may be private
     in ways they did not think of. A program is what was made for them. It is
     still the author's recipe, and leaving it out is one removal that costs
     the world nothing.

### Names

10. **How a thing is recognised from one run to the next.**
    - (a) A key on every entity a run made. Plain to see, a block on every one
      of a few hundred entities, and copied along whenever one is copied.
    - (b) **By its name in the made world, with the ids in the record.**
      Nothing on the entities. The lists are rewritten at merges by the
      machinery that rewrites every reference, and what was edited needs no
      bookkeeping: the generator gives the old version again whenever it is
      wanted.
    - (c) By a stored phrase, "the house nearest the bridge", looked up again
      after each run. It finds a target where a name would not; but it is a
      query kept as a string, which this format does not write, and two tools
      would find two houses.
    - **Recommended: (b)**, with (c)'s gain kept another way: a generator
      gives a role as a name (`inn` for the house nearest the bridge), so an
      edit to the inn goes to whichever house is the inn next time.

### Limits

11. **What a run does when it reaches one of its limits.** Every version
    bounds its runs by counts (steps, entities), so a run stops at the same
    point on every machine, and either answer keeps the digest true.
    - (a) It always fails, and there is no made world. Nobody takes half a
      village for a whole one.
    - (b) **The version says: it fails, or it ends there and what it had
      made is the made world.** A program with one endless loop still gives
      a place, the same everywhere, and a tool says that it ended early.
      LocalGPT's own draft does this.
    - **Recommended: (b).** The format cannot see the difference, so (a)
      would be a rule nobody can check; and a tool that writes programs with
      a model can still refuse to commit a run that ended early.

## Sound

Sound needed one decision of its own, and the format had made it: an entity
may carry `audio`, with a `radius` or without one. So a stream's water and a
village's wind are things with names, and nothing on the page treats them
apart. The loudness somebody turned down survives a windier day because
`audio` is counted member by member.

`SpawnAudioEmitter` is left out on purpose, and writing the page turned up a
defect beside it. [The session log](../session.md) does not say where that
op's sound lives. The Rust reference sets `audio` on the entity of that name;
the JS and Python references keep a list of their own, which `manifest.json`
has no field for, so after a fold to the head the sound is gone. It breaks the
rule that the fold is total, and it wants its own change with its own case.
Nothing here waits for it.

## Sameness, and what is promised

The format promises semantic replay and refuses to promise bit-exact replay
across engines ([CONTRIBUTING](../../CONTRIBUTING.md), "What we won't do").
This does not move that line. The promise here is a generator's about its own
output, it is about text and not pixels, and it is checked by one digest. A
reader for which the digest `differs` has lost nothing but the ability to run
that part again.

It is a promise that can be kept. The example generator is written three
times from the page: in JavaScript, in Rust compiled to a WebAssembly module,
and in Python. The three give the same bytes for every case, the largest seed
and 64 houses included, and refuse the same inputs. What makes it hold is on
the page: correctly rounded arithmetic, whole units before anything counts, a
stream for each named thing, limits in counts, and a version that never
changes once it is out.

## The cost

- **The format:** one block on an entity, two lines in the list of entity
  references, no op kind, no schema bump, no package format bump. The script
  that writes the list learns that a marked array means its elements, as the
  core's one marked array already does.
- **A reader:** nothing, unless it wants to say that a part was generated.
- **An authority that implements it:** the intake refusals, and the work of
  running again: about 200 lines in the draft reference, a panel for the
  orphans, and an engine for modules if it wants them.
- **A producer:** names that follow the plan, numbers rounded to whole units,
  and versions kept for good. The last is the real cost, and it falls on
  whoever makes the promise.
- **Size.** The example's record is under 400 bytes for 19 things, half of it
  the two digests and the program. Most of a large part's record is its list
  of ids, about four bytes a thing.

## A second user

The house rule is no feature with one implementer and no second user. No
producer ships a record yet. The nearest one is LocalGPT. Its land, planting
and song worlds already start from a seed and settings, and a branch of it
has most of these rules in a generator and code of its own: a run is one
entry, the hand's edits are found by running the old inputs, and what is no
longer made is kept and listed. The page was corrected from it in four
places: a made world has a name of its own, a reference to a removed thing
goes to the root, a version may end a run at a limit, and a thing whose new
place is gone stays where it is, with what it stands under. A second producer
has to come from somebody else. The extension enters as proposed and stays
there until a producer ships a record that somebody else's tool can check.

## Landing condition

1. The maintainer takes the eleven decisions, and the page follows them.
2. The change carries the page, this note, the schema, the registry entry, the
   entity-reference list with its copies in the five references, the name in
   the five references' lists, and the lines in
   [`ext-strict-determinism`](../extensions/strict-determinism.md),
   [the package](../package.md), [security](../security.md) and
   [the overview](../README.md) that point here.
3. It becomes experimental when a reference claims it and a second one passes
   `conformance/generator/`.

## What stays out

A language of the format's own, packages that hold only a recipe, creations
made by a run, runs inside runs, and making land while somebody walks. The
page's last section says why for each.
