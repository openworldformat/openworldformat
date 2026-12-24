# RFC: Character records — role, traits, relationships, a day schedule, and crowds

**Status:** proposed (2026-12-11), its decisions taken on 2026-12-11;
the crowd entered the registry as the extension `ext-crowd`, version
0.1, now experimental, whose normative text is
[`spec/extensions/crowd.md`](../extensions/crowd.md); the text records
entered it as the extension `ext-cast`, version 0.1, now experimental,
whose normative text is [`spec/extensions/cast.md`](../extensions/cast.md).
This note states the problem, the alternatives and the cost, per
[CONTRIBUTING](../../CONTRIBUTING.md). The maintainer decided the 23
points and the two follow-ups (1b and 12b) under "The decisions" on
2026-12-11, each as recommended. The schedule's decisions are taken
with the rest and enter with `ext-cast` version 0.2 (decision 1b).
Every choice is numbered, with its options and why; the alternatives
and their costs stay below as the record. Statements that follow from
the format or from a decision are kept apart, under "What follows".
For `ext-crowd`, both stages of the landing condition below are done:
the extension entered the registry as proposed, version 0.1, with its
page and its schema, and is experimental with the JS reference
evaluator and the `crowd_member` cases; the five references admit the
name and carry the block. For `ext-cast` 0.1, its landing condition
below is met: the extension entered the registry as proposed, version
0.1, with its page and its schema, and `schema/entity-refs.json`
carries `relationships[*].to`; it is experimental with the five
references as implementing authorities — each refuses what the page's
"Intake" refuses, with a JSON pointer, and warns on the receipt of the
batch whose delete left a `to` dangling or whose edit wrote one to an
entity number no entity holds — and with the round-trip test,
the 0.1 authoring cases and the merge case that rewrites a `to` passing
in all five. Nothing of `ext-cast` 0.2, the schedule, is normative yet,
and the status stays "proposed" until its landing condition is met.

In short: two extensions, proposed together. **`ext-cast`** rides on an
entity and holds what it is in the world (a role and a prominence), a
list of traits and its relationships to other entities; on a character
— an entity carrying an [`ext-npc`](../extensions/npc.md) block — it
also holds a day schedule: where the character is and what it does by
the hour. **`ext-crowd`** rides on an entity of its own and stands for
many people: a head count, an activity, and an area or a route they
fill. Who a character is, as prose, stays the entity's description in
`ext-about`. The rule over all of it: **no model runs anywhere.** A
record is data; whatever moves is a pure function of the record and the
time, the same in every reader and on replay.

## The problem

[`ext-npc`](../extensions/npc.md) 0.1 marks an entity as a character and
gives it a walk — idle, patrol or wander — ground following and an
optional dialogue. It leaves out, on purpose, everything about who the
character is and how it spends its day. A world builder that stages a
village, a street or a set wants more of the cast than that:

1. **What the character is in the world.** A fisherman, a guard, the
   ferry's owner; and how much it matters to the piece — a lead, a
   supporting part, someone in the background. A cast list is sorted
   and filtered by both.
2. **Who it is.** A few sentences a person or an agent reads before
   writing its lines or placing it in a scene, and a handful of short
   traits a tool can list and filter by.
3. **Its day.** Asleep at home until half past seven, outside the door
   until nine, whittling on the bench by the harbour until evening,
   home again before midnight. A patrol is a beat walked forever; a day
   is a sequence of places, and which one holds depends on the hour.
4. **Who it knows.** The sister, the man it owes money to, the rival
   across the square — links between characters.
5. **The people who are not characters.** Twelve round a campfire, ten
   queuing at a stall, sixty in the temple grounds. Nobody wants sixty
   entities with sixty names for a crowd; they want one record with a
   head count and an activity, and every reader to place the figures in
   the same spots.

Two things are outside this RFC's scope. Text is data whoever wrote it:
a persona may be written by a person or with a language model's help,
and the record holds the text either way, but nothing here asks a
reader to generate text. And nothing here draws an event at random: a
reader shows what the record and the time give, and nothing happens
that the record does not hold.

### What the format holds today

| Where | What | Why it is not the home |
|---|---|---|
| core `name` | the short unique name of any entity | the name, not a role; authors address the entity by it |
| [`ext-npc`](../extensions/npc.md) 0.1, on an entity | the marker, a walk, ground following, a dialogue | one walk for all time; nothing about who the character is; its strict intake refuses a key its page does not name |
| `ext-about`'s `description`, on an entity ([the descriptions-and-setting RFC](descriptions-and-setting.md), decided 2026-12-04) | free plain text, the answer to "What is this entity, and what is it for?" | prose: the home of a persona's sentences, but not a field a cast tool sorts or filters by |
| `ext-about`'s setting, on `meta` | era, region, genre, tone, naming, notes | the world's, not a character's |
| `ext-atmosphere`'s `time_of_day` block on the environment ([the environment-state RFC](environment-state.md), decided 2026-12-05) | the hour as a function of folded time: `hour(t)` | the only hour with a meaning; its decided page says nothing else reads it yet (decision 7) |
| `meta.time_of_day` | one hour, 0 to 24 | under the environment-state RFC, the at-rest copy of the `time_of_day` block's start hour, which a claiming reader never reads |
| creations and instances ([the world document](../world.md), "Reuse: creations and instances") | one definition placed many times | every copy is an entity with an id and a name; sixty people are sixty entities, and their placement is authored by hand |

Three facts about the references and the decided pages bear on the
choices below:

- **`ext-npc`'s intake refuses keys it does not name.** Its page
  ("Intake") says an implementing authority MUST refuse a block "holding
  a key this page does not name". A role or a schedule added inside the
  `ext-npc` block is therefore a version step that every 0.1 authority
  refuses (decision 1).
- **Expanding an instance remaps `parent` and nothing else.** In the
  Rust reference (`rust/src/instance.rs`, `expand_instances`) and the JS
  reference (`js/src/render.js`, `expandInstances`), a creation's parts
  get fresh ids and a part's `parent` is rewritten through them; every
  other field of a part is copied as written. A reference to another
  part — a core `look_at` target, or any extension's reference — keeps
  its creation-local id, which then names whatever world entity holds
  that id (decision 18).
- **Extension references are marked in their schema.** A field that
  holds an entity id carries `x-entity-ref` in the extension's schema
  file; `schema/entity-refs.json` is generated from the markers, and
  binding, merge rewriting and ingestion validation in all five
  references read it ([the world document](../world.md), "Identity";
  [the session log](../session.md), "The merge rules, exactly"). A new
  reference field joins that machinery by being marked, as
  `ext-cinematography`'s `aim_entity` did.

## The rules this RFC keeps

- **No model, no service, no unseeded randomness.** Every value a reader
  shows is read from the record or computed from it, the hour and `t`.
  The only random source is PCG32 as [`ext-npc`](../extensions/npc.md)
  pins it, seeded from the record's own `seed`.
- **Time.** `t` is the seconds of folded time since load, the same `t`
  the core behaviors and `ext-npc`'s walks use ([the world
  document](../world.md), "Behavior and triggers"). A pose at `t`
  depends on `t` and the document alone, never on the frames before it,
  so a seek lands where the clock says and a replay agrees.
- **The hour is `ext-atmosphere`'s.** A schedule reads the hour; it does
  not keep a clock of its own (decision 7).
- **No pixel promise.** What can be pinned are positions, facings, an
  entry index and an activity at a stated hour or `t`, and the place
  and facing of a crowd's members for a seed ("Conformance").
- **Format authority is upstream.** Where a rule could be left for a
  viewer to invent — what happens between two entries, where the
  seventh member of a crowd stands — this RFC writes it.

**Terms.** A reader *claims* an extension when it implements its
evaluation and says so, as a reference does in the registry's
`implementations`; an *implementing authority* is an authoring
authority that claims it. A *character* is an entity carrying an
`ext-npc` block. *The hour* is `ext-atmosphere`'s `hour(t)` ([the
environment-state RFC](environment-state.md), "The hour"), which also
defines `wrap`, folding any number into [0, 24); `wrap` below is that
function, and `rate` is the `time_of_day` block's, 0 when there is no
block. A *yaw* is a turn about the parent's +Y, in degrees, that points
local +Z along `[sin yaw, 0, cos yaw]` — `ext-npc`'s facing rule,
`atan2(dx, dz)` for a direction `d`. Yaws compare on the circle: 179.6°
and −180.4° are one facing.

## A sketch of the decided form

For orientation only; every field is argued under "The decisions". The
`schedule` is the form decided for `ext-cast` 0.2 (decision 1b);
the other fields are 0.1's.

A character, with the prose in `ext-about` and the walk in `ext-npc`:

```json
{"id": 12, "name": "Iwan", "transform": {"position": [0, 0, 0]},
 "shape": {"Capsule": {"radius": 0.3, "half_length": 0.6}},
 "ext-about": {"description": "Eighty-four days without a catch. Talks to the fish more than to people; wants rope and rivets before the storm."},
 "ext-npc": {"walk": {"kind": "idle"}, "follows_ground": true, "ground_offset": 0.9},
 "ext-cast": {
   "role": "lone old fisherman",
   "prominence": "supporting",
   "traits": ["few words", "stubborn"],
   "relationships": [{"to": 15, "kind": "owes money to"},
                     {"to": 19, "kind": "brother", "note": "they have not spoken in years"}],
   "schedule": [
     {"from": 5,   "position": [0, 0, 0], "activity": "asleep"},
     {"from": 7.5, "position": [6, 0, 8], "activity": "standing around", "travel": 0.25},
     {"from": 9,   "place": 41, "activity": "whittling", "travel": 0.5,
      "walk": {"kind": "wander", "radius": 8, "speed": 1, "wait": [1, 3], "seed": 12, "legs": 64}},
     {"from": 23,  "position": [0, 0, 0], "activity": "home", "travel": 1.5}]}}
```

Entity 41 is a bench, a root entity at `[12, 0, -4]`. A crowd, on an
entity of its own whose body is the figure each member is drawn with:

```json
{"id": 30, "name": "campfire crowd", "transform": {"position": [20, 0, 5]},
 "shape": {"Capsule": {"radius": 0.25, "half_length": 0.6}},
 "ext-crowd": {"count": 12, "activity": "around the campfire",
               "area": {"radii": [4, 2]}, "facing": "random", "seed": 7}}

{"id": 31, "name": "stall queue", "transform": {"position": [-6, 0, 2]},
 "shape": {"Capsule": {"radius": 0.25, "half_length": 0.6}},
 "ext-crowd": {"count": 10, "activity": "queuing",
               "route": {"points": [[0, 0, 0], [8, 0, 0], [8, 0, 6]], "width": 0.6, "speed": 0.5},
               "seed": 3}}
```

The worked numbers under "What follows" are computed from these three
records.

## The decisions

### The five that shape it

**1. One extension, two, or a version step of `ext-npc`?**

- (a) **`ext-npc` 0.2**, with role, traits, relationships and schedule
  inside the `ext-npc` block, and the crowd as a new block kind of the
  same extension. Cost: `ext-npc`'s intake refuses keys it does not
  name, so every 0.1 authority refuses a 0.2 block. Versioning rule 5
  says that once an extension version is registered "its spec page and
  conformance cases remain permanently", and that claiming version N
  means passing its version N cases forever; applied as
  `ext-cinematography` applied it from 0.1 to 0.4 — one page stepping
  its version, every earlier version's cases kept and still required —
  an `ext-npc` 0.2 keeps all that 0.1 promises, so the step itself
  costs little. What costs is the rest: the decided 0.1 page, its
  nineteen decisions and its pending evaluator are reopened before
  anything implements them; a reader that claims the walk must claim
  the text records and the crowd to claim the version; and a crowd is
  not a character, so the extension that marks a character would hold
  something that is not one.
- (b) **One new extension, `ext-cast`, holding both blocks**: a
  character block and a crowd block under one key, never both on one
  entity. Cost: a rule against two kinds of block on one entity; a
  reader's claim is per extension, so a viewer that evaluates schedules
  but draws no crowds, or the reverse, cannot say so; one landing
  condition for two evaluators that share nothing.
- (c) **Two new extensions, in this one RFC**: `ext-cast` for the
  records about an entity (role, prominence, traits, relationships,
  schedule) and `ext-crowd` for the crowd block. Nothing in this
  proposal ties a crowd to a character record. A reader claims what it
  evaluates; each extension lands with its own evaluator and cases; the
  "never both on one entity" rule goes away, since the keys differ.
  Cost: two registry entries, two pages, two names in every reference's
  registered list, two validators.

**Decided (2026-12-11): (c).** The two blocks share a purpose and
nothing else: not a field, not a function, not a reader. (a) is turned
down for refusing every 0.1 authority and reopening a decided page; (b)
for one claim covering two unrelated evaluators.

**1b. Does the schedule enter with `ext-cast` 0.1, or as 0.2?** The text
records and relationships are metadata, whose conformance is a
round-trip test ([profiles](../profiles.md)); the schedule needs an
evaluator, and a schedule entry's walk needs `ext-npc`'s walk evaluator,
which no reference has yet.

- (a) **0.1 holds everything**, as the environment-state RFC kept its
  moving day in 0.1 because conformance asserts it. Cost: the text
  records cannot leave proposed until a schedule evaluator exists.
- (b) **Staged: 0.1 holds role, prominence, traits and relationships;
  0.2 adds the schedule**, its form decided here. Cost: two rounds of
  page and registry work; until 0.2 lands, a 0.1 implementing authority
  refuses a block holding `schedule`, a key its page does not name — the
  cost 1(a) is charged with, here paid once by the extension's own first
  step. The 0.1 page names `schedule` as 0.2's key, so the refusal says
  why. The step from 0.1 to 0.2 follows rule 5 as above: one page, the
  0.1 cases kept and still required.

**Decided (2026-12-11): (b).** The text records are ready to land as
soon as the five references carry and check them; the schedule waits on
two evaluators, one of them `ext-npc`'s. Deciding the schedule's form
now means 0.2 needs no second RFC. It does not let a producer write a
schedule before 0.2 lands: a 0.1 authority refuses it.

**2. The names.** Options for the records about an entity: `ext-cast`,
`ext-character`, `ext-people`, `ext-life`. For the crowd: `ext-crowd`,
`ext-extras`, `ext-throng`. `ext-cast` names a production's company of
characters. "Cast" is no field name in the spec or the schema; the word
appears only as a verb, in a light's `shadows` description ("Whether
this light casts shadows"). `ext-character` reads as the marker, which
is `ext-npc`'s; `ext-life` reads as simulation; `ext-extras` is film
jargon; `ext-throng` is rare.

**Decided (2026-12-11): `ext-cast` and `ext-crowd`.**

**3. Where the records sit.**

- (a) **On entities.** The `ext-cast` block on the entity it describes;
  the crowd block on an entity of its own, whose transform places the
  crowd. `ModifyEntity` with the key in its patch replaces the block
  whole, as `ext-npc` and `ext-about` do; a merge rewrites the block's
  marked references; the records are in `manifest.json` and in the log
  like any entity field.
- (b) **A cast list on `meta`**, keyed by entity id, and crowds in it.
  Cost: `meta` has no room for extension keys in the Rust reference
  until the descriptions RFC's `extra` map lands; `ModifyWorld` commits
  `meta` whole, so two branches that edit two characters undo each
  other on a merge; a crowd has no transform.
- (c) **On the environment.** Cost: the same whole-value merge, and
  nothing to do with how the world is lit.

**Decided (2026-12-11): (a).** Per-entity patches keep two authors
editing two characters out of each other's way, and a crowd gets a
transform, a name, a parent and an id for free.

**4. A persona as prose: where does it live?** `ext-about` gives an
entity a `description`, the answer to the RFC's question "What is this
entity, and what is it for?"

- (a) **`ext-about`'s `description`.** On a character it is the persona:
  who they are, their history, what is on their mind. No field of
  `ext-cast` repeats it.
- (b) **A `persona` field in `ext-cast`**, with `ext-about`'s
  description kept for something else. Cost: two prose fields on one
  entity with no rule a writer can follow for which sentence goes
  where; two readers that each read one of them see different people.
- (c) **Both, `persona` winning on a character.** Cost: (b)'s, and a
  precedence rule.

**Decided (2026-12-11): (a).** The line falls here: prose a reader of
text uses is `ext-about`'s; fields a tool sorts, filters or links by are
`ext-cast`'s. The privacy rule `ext-about` carries — tools SHOULD warn
that the text travels with the package — covers the persona with it.

**5. Which structured fields sit beside the role?**

- (a) **`traits` only**: a list of short strings ("few words",
  "stubborn") a cast tool can list, sort and filter by.
- (b) **`traits` and `wants`**: (a), and one string for what is on the
  character's mind now. Cost: nothing in the format reads `wants`; the
  description already holds it as prose; and one such field invites the
  next — fears, secrets, a backstory — each a second home for a
  sentence the description holds.
- (c) **Neither**: role and prominence only. Cost: a cast tool that
  filters by trait parses prose.

**Decided (2026-12-11): (a).** A list is a structure prose does not
give; a want is a sentence, and sentences live in the description.

### The schedule

**6. Which `ext-cast` records need an `ext-npc` block?**

- (a) **Every `ext-cast` block** sits only on a character. Cost: a
  text-only record carries a walk. An `ext-npc` block's default walk is
  an idle with a radius of 10 m: in a claiming reader the entity turns
  to a visitor within 10 m, and on an entity with an
  `ext-cinematography` track the idle replaces the keyed rotation (the
  `ext-npc` page, "The walk and a track"). A staged actor on a track or
  a statue with a role must write `{"walk": {"kind": "idle", "radius":
  0}}` to stay as it was. And under 1b(b), 0.1 has no schedule at all,
  so the reason — a schedule's walks are `ext-npc`'s — does not reach
  it.
- (b) **None**: `ext-cast` is a marker of its own, and a schedule runs
  on any entity. Cost: two markers for "is a character", and a schedule
  with no walk to borrow and no `follows_ground`.
- (c) **Only a `schedule`**: role, prominence, traits and relationships
  sit on any entity; a `schedule` needs an `ext-npc` block on the same
  entity, and an implementing authority refuses a batch that leaves a
  schedule on an entity without one, whichever of the two the batch
  changed.

**Decided (2026-12-11): (c).** The text records describe a boat or a
statue as well as a fisherman; only the schedule borrows `ext-npc`'s
walk and ground.

**7. Where does the schedule's hour come from?** The environment-state
RFC's decided page says, under "What is not here": "Anything else
reading the hour: no trigger event, no behavior, and no other light — a
lamp that comes on at dusk — follows it. Those need a core way to read
the hour and are their own RFC." A schedule is such a reader. The
maintainer decided that sentence, and decided this point knowing that
the choice taken amends it.

- (a) **Read `ext-atmosphere`'s hour now**, exactly as the
  environment-state RFC defines it — the `time_of_day` block when it is
  readable, and an absent block reading as start 12, rate 0 — and amend
  that sentence to name `ext-cast` as a reader. A reader that claims
  `ext-cast` evaluates that one formula whether or not it claims
  `ext-atmosphere`'s sun and keys. In a world with no block every
  schedule stands at hour 12, as an hour-form sun would. Cost: one
  extension reads another's block, so an edit to the day re-bases every
  schedule with it — which is the point: the sun and the fisherman keep
  one clock; a page sentence the maintainer decided is amended;
  `ext-cast` 0.2 lands after `ext-atmosphere` is on main.
- (b) **Wait for a core hour**: the schedule enters only once the core
  has a way to read the hour, by its own RFC. Meanwhile `ext-cast` 0.2
  does not enter, and nothing places a character by the hour. Cost: a
  form decided here waits on a core RFC nobody has opened; the moving
  day `ext-atmosphere` already defines moves no one.
- (c) **A clock of `ext-cast`'s own**, a start hour and a rate on the
  schedule. Cost: two clocks that disagree — the sun sets at one hour
  and the fisherman goes home at another — and a second form of a
  formula the format already has.
- (d) **(a), with `meta.time_of_day` counting when there is no block**:
  the hour is `wrap(meta.time_of_day)`, still. Cost: a second
  definition of the hour. The environment-state RFC decided that "the
  block wins" and that an absent block reads as start 12, so in such a
  world an hour-form sun reads 12 and the fisherman reads the core
  field; they agree only if the `ext-atmosphere` page changes too.

**Decided (2026-12-11): (a).** The format already has one hour that
moves, with a decided formula and conformance; reading it as defined
costs a reader one line and keeps one clock. (b) leaves the schedule
waiting with no date for the core RFC; (c) is turned down for two
clocks; (d) for a second definition of the hour. The amendment to the
atmosphere page's sentence lands with the schedule's version of the cast
extension, not with this RFC.

**8. Between entries: a jump, or a move?**

- (a) **A move measured in hours of the day.** An entry's `travel`
  (hours, default 0) is how long, at the start of the entry, the
  character takes to get from where the previous entry left it to where
  this one starts, in a straight line, at a constant rate in the hour.
  The pose is a function of the hour and the day's rate — under
  decisions 9(b) and 10(b) the move's ends depend on `|rate|` and on
  whether it is 0 — and never of when a reader loaded: at a moving day
  the character walks; at a still day it holds; at a backward day it
  walks the move backwards.
- (b) **A jump at `from`**: the character is at the new place the
  instant the entry starts. Cost: teleporting townsfolk at every
  boundary.
- (c) **A move at a walking speed in seconds of `t`**, starting when the
  hour reached `from`. Cost: the arrival depends on `rate` (a 24-minute
  day and a real-time day need different speeds to look alike), and at
  a still or backward day the moment the hour "reached" `from` needs
  rules of its own.

**Decided (2026-12-11): (a).** It is the only form whose pose is a
function of the hour and the day's rate, with no moment that depends on
when a reader loaded. A writer who wants a jump writes `travel` 0.

**9. The walk's clock.** An entry may carry a walk (decision 11): a
wander round the bench, a patrol along the quay. On what clock does it
run?

- (a) **From `t`**, as `ext-npc` evaluates a walk: the walk has been
  running since load, whatever the hour. Gains: the `ext-npc` evaluator
  is reused unchanged; the at-rest walk copy is the entry's walk as
  written; an edit to `rate` leaves a resting walker where it was.
  Cost: a `patrol` with `mode` `once` finishes its round a few seconds
  after load and stands on its last point at every visit, every day, so
  "at nine, walk down the quay to the boat" cannot be written; an entry
  walk's `phase` is an offset from load; the character arrives
  somewhere new each day — in the sketch, at hour 9.5 (`t` = 210 on a
  day of `start_hour` 6 and `rate` 60) the wander stands at `[8.284170,
  0, −5.093922]`, 3.873507 m from the bench it was walking to; and the
  seam (decision 10(b)) needs each walk sampled at two more times.
- (b) **From the moment the move ended**: at rest at an entry's place,
  the walk is evaluated at `w = 3600 × (e − m) / |rate|` in place of
  `t` (its `phase` still added), where `e` is the hours since the entry
  began and `m` the move's length in hours ("The schedule, as a
  function"). `w` is a function of the hour, so a backward day plays the
  walk backwards and every day repeats. With `rate` 0 — a still day, or
  no `time_of_day` block — the hour never reaches `from`, there is no
  such moment, and the walk runs from `t`. Gains: `once` and `phase`
  mean what a writer expects; the character arrives at the place every
  day (a wander starts on its centre, a patrol at its pose at `w = 0`);
  the seam's two ends are fixed for each entry and can be kept in a
  table. Cost: every day is the same day; an edit to `rate` re-bases a
  resting walker (its `w` changes with `|rate|`), as it re-bases the
  hour; a still day needs the fallback to `t`; and the at-rest walk
  copy needs a `phase` — the walk's time at `t = 0` — to agree at load
  with a reader that claims `ext-npc` alone (decision 15).

**Decided (2026-12-11): (b).** A schedule is a day; a walk inside it
should start when the character gets there. Since `w` advances one
second per second of `t` on a forward day of any rate, a walk looks the
same speed whatever the day's rate.

**10. The seam between a walk and a move.** When the next entry's move
starts, where does it start from, and where does it end?

- (a) **At the places**: the move runs from the previous entry's place
  to this entry's, a function of the hour alone. Cost: when the
  previous entry has a `patrol` or `wander` walk, the character jumps,
  at the instant the hour reaches `from`, from where its walk stood to
  that entry's place; under 9(b), in the sketch, 5.011729 m at hour 23,
  from where the wander ends to the bench, and none on arrival, since a
  wander starts on its centre; under 9(a), 0.946624 m on leaving at
  `t` = 1020 and 3.873507 m on arriving at `t` = 210. Under 9(b) a
  producer avoids the jump by ending the walk where the move starts — a
  `patrol` with `mode` `once` whose points run from the place and back
  to it, in a round shorter than the entry — and by starting a patrol
  on the place.
- (b) **At the walks' ends**: the move runs from where the previous
  entry's walk stands when that entry ends to where this entry's walk
  stands when the move ends. Under 9(b) those are fixed for each entry:
  the previous walk at `w = 3600 × (span − m) / |rate|` of the previous
  entry, and this walk at `w = 0`; no walk is sampled at any other
  time. Under 9(a) they are the previous walk at `t₁ = t − 3600 × e /
  rate` and this one at `t₂ = t + 3600 × (m − e) / rate`, the moments
  the hour was or will be at the move's two ends, for either sign of
  `rate`. Either way, at `rate` 0 there is no such moment and the move
  falls back to (a). Cost: two walk samples per entry under 9(b), or per
  frame under 9(a); an edit that sets `rate` to or from 0 switches a
  travelling character between the two rules.

**Decided (2026-12-11): (b).** It removes the seam wherever the day
moves, which is wherever a seam can be seen, and under 9(b) costs two
fixed samples per entry. The worked example checks it: evaluated 1e-6 s
either side of every entry start and every arrival, at `rate` 60 and at
−60, the position steps by at most 1.378e-6 m — what the move and the
wander cover in those 2e-6 s at their speeds, with no jump.

**11. The schedule and `ext-npc`'s walk.** Options: (a) an entry may
carry its own `walk`, an `ext-npc` walk object, which runs at the
entry's place once the move is done, on decision 9's clock; an entry
without one reads as `{"kind": "idle"}` standing at the place; the
`ext-npc` block's own `walk` is not read while a schedule is readable,
and serves as an at-rest copy (decision 15); (b) the block's `walk` runs
at every place, shifted to it. Cost of (b): a patrol's points are
absolute in the parent frame and cannot be shifted without a new rule,
and a character cannot sit at home and wander the market. **Decided
(2026-12-11): (a).** Three substitutions make an `ext-npc` walk fit a
place: a `wander` whose `center` is absent wanders round the entry's
place (`ext-npc` reads it as the authored position); an `idle` stands at
the place (`ext-npc` stands it at the authored transform); and a
`patrol` of fewer than two points, which `ext-npc` stands at the
authored transform, stands at the place as an idle does — under a
schedule the authored transform is only a copy. A `patrol`'s points stay
absolute; a writer SHOULD put its first point at the place.

**12. A place: an entity, or a position?** Options: (a) either —
`place`, an entity reference, bindable by name at intake and marked
`x-entity-ref`; or `position`, `[x, y, z]` in the character's parent
frame — exactly one per entry; (b) positions only; (c) entities only.
**Decided (2026-12-11): (a).** A home or a bench is often an entity
already, and moving the bench should move where the fisherman sits; a
spot on the quay is not.

**12b. How is a place entity read?** The choice differs from the core's
reading of an `orbit` centre, which is "the `center` entity's authored
`transform.position`": the local position as written, not composed
through parents.

- (a) **Composed, at the authored pose**: the place's authored local
  position, carried into world space through its authored parents'
  transforms (translation, rotation, scale), then into the character's
  parent frame through the inverse of the character's authored parent
  chain. No behavior, walk, schedule or track is applied to either
  chain, so a character whose place is another scheduled character goes
  to where that one was authored, and no chain of places can loop. If
  the character's parent chain cannot be inverted — a composed scale
  with a component whose magnitude is 1e-12 or less, or a non-finite
  number — the place does not resolve, and decision 13 applies.
- (b) **The core's reading of a centre**: the place's
  `transform.position` as written, taken as a position in the
  character's parent frame. Cost: a bench under a pier gives its
  position relative to the pier, and a character under another parent
  reads it in the wrong frame; the two agree only when the place and the
  character share a parent.

**Decided (2026-12-11): (a).** Places are where scenes put things under
other things — a bench on a pier, a stool in a house — and a schedule is
written by someone pointing at them.

**13. A place that does not resolve.** A `DeleteEntity` can leave an
entry naming an entity that is gone; the session log says the fold keeps
reading and the authority warns on the batch that caused it ([the
session log](../session.md), "Authoring"). Options: (a) the entry stands
at the nearest earlier entry's place that resolves, counting back round
the day, and with none at the character's authored position; its
activity still shows; (b) the schedule stops and the `ext-npc` walk
runs; (c) the entry is skipped as if absent, so the previous entry runs
on. Cost of (b): one deleted bench switches off a whole day. Cost of
(c): the activity of the skipped entry is lost and the entry spans
change. **Decided (2026-12-11): (a).** It changes one entry's place and
nothing else. The stand-in is the entry's place wherever the schedule
uses one: as `P_k`, where an idle stands, and as a wander's absent
centre.

**14. Behaviors that replace the position.** `ext-npc` says a writer
MUST NOT give a character with a `patrol` or `wander` walk the core
`orbit` or `path_follow`, which replace the position, or `bounce`, which
replaces its Y, and its authority refuses such a batch. A schedule
replaces the position under every entry, idle ones and moves included.
Options: (a) extend the rule to any entity with a readable schedule: a
writer MUST NOT give it `orbit`, `path_follow` or `bounce`, and an
implementing authority refuses a batch that leaves both, whichever of
the two the batch changed; (b) let the behaviors apply after the
schedule, as they would after an idle. Cost of (b): an `orbit` or a
`path_follow` throws the schedule's position away, and a `bounce` sets a
height the schedule and the ground also set. **Decided (2026-12-11):
(a)**, `ext-npc`'s rule carried over.

**15. The at-rest copies and the authority.** A reader that claims
`ext-npc` but not `ext-cast` draws the entity's transform and runs the
`ext-npc` block's walk; a reader with neither draws the transform. The
copies are those values, written to show the scheduled character at
load. Under the decisions, the copies are:

| Copy | Covered when | Its value |
|---|---|---|
| the transform's `position` | the entity has a readable schedule | the schedule's position at `t = 0`, with no visitor |
| the transform's `rotation` | as above, and the schedule gives a facing at `t = 0` (a move, a move's direction held at a place, or an entry walk that faces) | that yaw, as a rotation about +Y |
| the `ext-npc` block's `walk` | the entity has a readable schedule | the walk of the entry in force at `hour(0)`, after decision 11's substitutions — an absent entry walk written as `{"kind": "idle"}`, a wander's absent `center` written as the place's position, a patrol of fewer than two points written as `{"kind": "idle"}` — and, when the character is at rest at `t = 0` under 9(b) at a non-zero rate, with its walk time at `t = 0`, `w₀`, carried into the `phase` of a wander (`phase + w₀`) or of a patrol of two or more points (`phase + σ × w₀`, `σ` the sign of its speed); an idle has no `phase` |

A rotation the schedule does not set is the authored rotation, so it is
no copy of anything. Scale is never covered. With the `phase` copy, a
reader that claims `ext-npc` alone shows the walk where the schedule
shows it at load, and keeps agreeing until the entry ends on a forward
day; on a backward day the two part at once, since the schedule plays
the walk backwards. Under the sketch with `start_hour` 12 and `rate`
60, the wander is at rest at load with `e` = 3, so `w₀` = 3600 × (3 −
0.5) / 60 = 150: the copy is the wander with its `center` at `[12, 0,
−4]` and a `phase` of 150, and the position copy is `[15.536340, 0,
1.694266]`. A patrol's round time is `σ × t + phase`, so at a negative
speed the copy subtracts: `ext-npc`'s example patrol (`[0, 0, 0]`, `[6,
0, 0]`, `[6, 0, 6]`, loop, wait 1) at speed −1.4 with `w₀` = 150 stands
in the schedule at `t` = 0 at `[6, 0, 4.767532]`; its copy with a
`phase` of −150 stands there too, where one of +150 would stand at `[6,
0, 5.117749]`.

- (a) **A producer writes the copies; an implementing authority
  warns.** An implementing authority evaluates the schedule a batch
  leaves at `t = 0` and, where a covered copy is missing or differs —
  a position by more than 1e-4 m, a rotation by more than 1e-3°, the
  posed tolerances of the motion behaviors' conformance; a walk that is
  not the same object after both are read with `ext-npc`'s defaults, a
  wander centre within 1e-4 m and a `phase` within 1e-6 s — commits the
  batch and names each copy in a warning on the receipt. This is the
  pattern the environment-state RFC decided (its decision 5(a)).
- (b) **The authority refuses** a batch that leaves an untrue copy, or
  repairs it with added ops. Cost: the environment-state RFC's 5(b) —
  an author who knows only the core cannot move the character, and a
  merge breaks the copies anyway.
- (c) **No copies.** Cost: a reader without `ext-cast` shows the
  character wherever its transform happens to be.

**Decided (2026-12-11): (a)**, following the environment-state RFC. The
schedule wins in a reader that claims it; the copies are a courtesy to
readers that do not.

### Relationships and references

**16. Relationships.** Each is `{to, kind, note}` in a list on the
entity.

- Direction. (a) **Directed**: the list on A says what A is to B, or
  how A stands toward B; a mutual one is written on both sides, and the
  two may differ ("brother" on one, "younger brother" on the other).
  (b) Undirected, stored once. Cost of (b): which side holds it, and
  what a reader of the other side does to find it.
- Kind. (a) **Free text** ("owes money to", "sister", "rival"), as the
  descriptions RFC chose for the setting: the readers are people and
  agents. (b) A closed list (family, friend, rival, employer…). Cost of
  (b): a list argued over before anyone uses it, and every real
  relationship squeezed into one of its words.
- The reference. `to` is an entity reference, bindable by name at
  intake, marked `x-entity-ref` so the generated list, name binding,
  merge rewriting and ingestion validation all reach it. A `to` naming
  a deleted entity is skipped by readers and warned on by the
  authority, as decision 13. A relationship to the entity itself is
  refused. One to any other entity — a character, a boat, a house — is
  admitted without a warning: under decision 6(c) the records are not
  only for characters, and a warning on a fair use is noise.

**Decided (2026-12-11): directed, free-text kind, marked reference.**
Two points the review of the five authorities left open, the maintainer
decided on 2026-12-24, and the page's "Intake" states: a relationship
written to an entity number that no entity holds is admitted with one
warning, on the batch whose edit wrote it — as a `look_at` target
written that way is — neither silently admitted nor refused; and an
entity the batch made and deleted again is a deleted entity, so the
batch warns of the relationship it left.

**17. Relationships that change, and their state.** Options: (a) none:
the list is document state, changed by an edit like any field; (b) a
reserved `cast.` state namespace for relationships changed in play.
**Decided (2026-12-11): (a).** Nothing in play changes them yet; as
`ext-npc` reserved `npc.`, a later version that stores relationships in
play would reserve `cast.`, its keys in the form the state document
gives ([the string forms](../grammar.md), "The state document"); (b) is
turned down, and nothing is reserved now.

**18. References inside a creation's parts.** A creation's parts carry
ids local to the creation, and expansion remaps only `parent` (above).
A `place` or a `to` inside a part, or inside an instance's override
patch, holding a part-local id would name whatever world entity holds
that id once the instance expands — a different entity in every world
the creation is placed in. An `ext-atmosphere` sun block on a
creation's part raises the same question, and holds no reference.

- (a) **Refused**: an implementing authority refuses a `place` or a
  `to` inside a creation's part or an override patch, with a JSON
  pointer; the rest of the block — role, traits, a schedule of
  positions — is admitted there, since positions are in the part's
  parent frame and ride every copy, as `ext-npc`'s walk does.
- (b) **Unread and unchecked**: readers ignore the references inside
  parts and authorities admit them.

**Decided (2026-12-11): (a).** A block with no reference can be left
unread at the cost of a value that does nothing; here, a reference that
cannot be remapped silently binds to the wrong entity in every reader
that does read it, and an older reader that knows no better will.
Refusing it costs a creation that bundles a character with its own
bench; that waits until expansion remaps marked references, which is a
core question and its own RFC.

### Crowds

**19. What a crowd is.**

- (a) **A block on an entity of its own.** The entity's transform places
  the crowd, its body is the figure each member is drawn with, and its
  members are not entities: no ids, no names, no ops per member, not
  addressable by any reference. A reader that claims `ext-crowd` draws
  `count` copies of the body at the members' poses, instead of the body
  at the entity's origin; a reader that does not draws the body once,
  at the origin — one stand-in for the crowd; a reader that draws
  nothing (a headless fold, a reader of text) reports the head count
  and the activity.
- (b) **Members as entities**, spawned by the producer from the record
  or by instancing a creation `count` times. Cost: sixty ids, sixty
  names and sixty spawns for one crowd; an edit of the head count is
  sixty ops; placement authored by hand.
- (c) **A crowd on `meta` or the environment.** Cost: decision 3's.

**Decided (2026-12-11): (a).** What the body covers, exactly, is under
"What follows".

**20. Where the members stand.** Members should stand apart, and every
reader must place them alike.

- (a) **Vogel's sunflower spiral in an ellipse**: member `i` of `n` at
  radius fraction `√((i + 0.5) / n)` and angle `i × γ + 2π × u₀`, with
  `γ = π(3 − √5)` radians, the golden angle; one seeded draw turns the
  whole pattern, so two crowds of one size differ. It spreads members
  evenly over the area with no overlap test and no loop, in closed
  form. It promises no gap: the spacing shrinks as the count grows, and
  4096 members in a circle of radius 4 m stand closer than a body's
  width. Twelve in a circle of radius 4 m stand at least 1.785207 m
  apart; the sketch's twelve in its ellipse of radii 4 and 2 m, at
  least 1.007366 m. Cost: the pattern is regular to a trained eye;
  changing `count` moves every member, since each one's radius depends
  on `n` (below).
- (b) **Uniform random points**, three draws a member as `ext-npc`'s
  wander targets. Cost: overlapping figures; in a crowd of twelve in a
  circle of radius 4 m, two members stand within 0.5 m of each other in
  about 63 % of placements (a simulation of 20 000).
- (c) **Poisson-disc sampling** with a fixed number of tries. Cost: a
  loop whose result depends on the order of rejections, harder to state
  and to pin; still no guarantee of `count` members.
- (d) **A fixed density**: member `i` at a radius that depends on `i`
  only (spacing × `√(i + 0.5)`), so changing `count` adds or removes
  members at the rim and leaves the others where they stood. Cost: the
  area grows with the head count instead of being authored; a crowd of
  sixty in "the temple grounds" no longer fits the grounds.

**Decided (2026-12-11): (a).** A member has no identity to keep, so a
head-count edit that reflows the crowd costs nothing a reader can lose;
(d), which keeps members put across that edit, is turned down.

**21. Do crowds move?** Options: (a) an area crowd stands; a route crowd
stands at `speed` 0 or flows along the route at `speed` metres a second,
each member's place a function of `t`; (b) members wander, each an
`ext-npc` wander with a derived seed. Cost of (b): `count` rounds of up
to 1024 legs to evaluate per frame. **Decided (2026-12-11): (a).** A
queue that shuffles forward, a procession and a street flow are routes;
a milling crowd is a later version.

**22. The head count's bound.** Options: 1..4096, 1..65 536, none.
[Security](../security.md) asks loaders to defend against resource
exhaustion; a crowd's cost is linear in its count. **Decided
(2026-12-11): 1..4096.** A reader clamps a larger count to the bound; an
implementing authority refuses it.

### The smaller ones

**23. `prominence` and the text.** For `prominence`: (a) a closed list,
`lead`, `supporting`, `background`, an unknown value read as absent; (b)
free text; (c) no field. **Decided (2026-12-11): (a).** It is the one
field a cast tool groups by, so its values must compare, and three
values are the fewest that tell a lead from a passer-by. For the text:
role, traits, a relationship's `kind` and `note`, an entry's `activity`
and a crowd's `activity` are plain text in one language, as `ext-about`
and `ext-npc`'s dialogue decided; a length limit is an authority's
policy, reported as a warning; the privacy warning of `ext-about`
reaches `ext-cast`'s text too — tools SHOULD warn that it travels with
the package. **Decided (2026-12-11): as stated.**

## What follows

These are not choices: they follow from the format or from the
decisions, and the pages would state them.

### `ext-cast`, on an entity

| Field | Type | Default | Rule |
|---|---|---|---|
| `role` | string | absent | what the entity is in the world, a phrase |
| `prominence` | `"lead"` \| `"supporting"` \| `"background"` | absent | how much it matters to the piece |
| `traits` | list of strings | `[]` | short traits a tool lists and filters by |
| `relationships` | list of relationships | `[]` | links to other entities |
| `schedule` | non-empty list of entries | absent | 0.2 only, on a character: where it is and what it does by the hour |

A relationship:

| Field | Type | Default | Rule |
|---|---|---|---|
| `to` | entity reference | — (required) | the other entity; bindable, marked `x-entity-ref` |
| `kind` | string | — (required) | what this entity is to it, or how it stands toward it |
| `note` | string | absent | anything more |

An entry:

| Field | Type | Default | Rule |
|---|---|---|---|
| `from` | number in [0, 24) | — (required) | the hour the entry starts; entries strictly increasing by `from` |
| `place` | entity reference | — | where, read as decision 12b(a) says; bindable, marked `x-entity-ref` |
| `position` | `[x, y, z]` | — | where, in the character's parent frame |
| `activity` | string | absent | what the character does there |
| `travel` | number, hours, ≥ 0 | `0` | how long the move into the entry takes, at its start; a `travel` longer than the entry's span is admitted and reads as the span; in a schedule of one entry it reads as 0 |
| `walk` | an `ext-npc` walk object | `{"kind": "idle"}` | how the character moves once at the place |

Exactly one of `place` and `position` is required.

### The schedule, as a function

Given the hour `H` (decision 7), the day's `rate` and `t`, with
entries `0 … n−1`, indices counted round the day (entry `n` is entry 0,
entry −1 is entry `n − 1`). Within this function `r` is `rate`, read as
0 when `|rate|` is 1e-9 or less, so no walk time overflows; the hour
itself is computed from `rate` as the environment-state RFC writes it.

**Places.** `P_j`, entry `j`'s place in the character's parent frame:
a `position` as written; a `place` entity at its authored pose — its
authored local position carried into world space through its authored
parents' transforms (translation, rotation, scale), then into the
character's parent frame through the inverse of the character's
authored parent chain, with no behavior, walk, schedule or track
applied to either chain. A `place` does not resolve when the entity is
gone, when it is the character itself, when the character's parent
chain cannot be inverted (a composed scale component of magnitude 1e-12
or less, or a non-finite number), or when the character is a
creation's part or an entity carrying `creation_id`, an expanded part
(decision 18). An entry whose place does not resolve stands in: its
`P_j` is the nearest earlier entry's place that resolves, counting back
round the day, and with none the character's authored position. The
stand-in is the entry's place wherever the function uses one.

**Walks.** `W_j(x)` is entry `j`'s walk — `{"kind": "idle"}` when the
entry has none or one the reader cannot read — evaluated by `ext-npc`'s
formulas with `x` in place of `t` (its `phase` still added), after three
substitutions: an `idle` stands at `P_j`; a `wander` whose `center` is
absent wanders round `P_j`; a `patrol` of fewer than two points reads as
an `idle` at `P_j`. `ext-npc`'s patrol and wander are written with `mod`
and a clamp and give a pose at any real `x`; an idle stands at `P_j`
whatever `x` is.

1. **The entry in force**, `k`: the last entry whose `from` is at most
   `H`; if none is, the last entry — the day before's, across midnight.
   One entry is in force all day.
2. **Spans, times and moves.** For any entry `j`, `span_j =
   wrap(from_{j+1} − from_j)`, and 24 for a single entry; `m_j`, the
   move's length, is `travel_j` clamped to `[0, span_j]`, and 0 for a
   single entry whatever its `travel`. From here on the move's length is
   always `m_j`, never `travel_j`. The hours into entry `k` are `e =
   wrap(H − from_k)`. Entry `j`'s *end time* is `3600 × (span_j − m_j) /
   |r|` when `r` is not 0, and `t` when it is.
3. **The move's ends**, `A_j` and `B_j`. With `r` not 0: `A_j = W_{j−1}`
   at the end time of entry `j − 1`, where the previous walk stands when
   its entry ends, and `B_j = W_j(0)`, where this walk starts. With `r`
   0: `A_j = P_{j−1}`, `B_j = P_j`. For a single entry both are taken as
   the formulas give them, with entry `j − 1` being the entry itself.
4. **Facings.** The *move's yaw* of entry `j` is the yaw of `B_j − A_j`;
   with no horizontal direction (1e-12 m or less) it is the yaw entry `j
   − 1` *ends with*. An entry ends with: for an `idle`, its move's yaw;
   for a `patrol` or a `wander`, the facing `ext-npc` gives its walk at
   the entry's end time, or, where `ext-npc` falls back to the authored
   rotation, the yaw the entry before it ends with. Counting back stops
   after `n` entries; when no entry gives a yaw, the authored rotation —
   `ext-npc`'s "nearest leg before it with one".
5. **Moving**, while `e < m_k`: at `A_k + (e / m_k) × (B_k − A_k)`,
   facing the move's yaw. No visitor turns a moving character.
6. **At the place**, once `e ≥ m_k`: at `W_k(w)`, with `w = 3600 × (e −
   m_k) / |r|` when `r` is not 0, and `w = t` when it is. A `patrol` or
   `wander` faces as `ext-npc` says. An `idle` holds the move's yaw —
   constant for each entry at a non-zero rate — and turns to a visitor
   as `ext-npc`'s idle does, with its `radius` measured from the
   scheduled position; no visitor, a visitor outside the radius, and a
   visitor within 1e-12 m of it horizontally each give the held yaw,
   where `ext-npc` gives the authored rotation.
7. **What a reader shows**: the position and the yaw, which replace the
   entity's position and rotation in its parent frame exactly as an
   `ext-npc` walk does, before the core behaviors; `follows_ground`
   and `ground_offset` from the `ext-npc` block apply to the result;
   the entry index `k`; its `activity`, which a reader MAY show as a
   caption; and whether the character is moving. How an activity looks
   is the reader's.

The hour standing still holds the schedule where the function puts it —
the entry, the move's fraction, the place — while an entry's walk goes
on running on `t`; the hour running backwards runs the same function
backwards, the walks included; nothing is stored, and a seek lands where
the hour and `t` say. A single entry's walk restarts at `w = 0` each
time the hour passes its `from`: with `m` of 0, the character steps from
where its walk ended to where it starts.

**Worked example.** The sketch's character, its bench at `[12, 0, −4]`,
the wander that of `ext-npc`'s worked example (radius 8, speed 1, wait
`[1, 3]`, seed 12, 64 legs) round the bench. Each number below was
computed by a short script that implements the function above and
`ext-npc`'s PCG32 and wander as their pages write them; the script
reproduces `ext-npc`'s seed-12 draws (`0x51af0a5e`, `0x3a589a59`,
`0x327eaf42`) and its wander at `t` = 10 (`[1.403577, 0, 2.713466]`,
−25.513154°, a round of 601.219157 s) before computing anything here.
Positions are printed to six places.

At a still hour (`rate` 0, so moves run between the places and the
walks from `t`):

- `H` = 7.6: entry 1, `e` = 0.1 of a 0.25 h move, fraction 0.4, from
  `[0, 0, 0]` to `[6, 0, 8]`: at `[2.4, 0, 3.2]`, yaw `atan2(6, 8)` =
  36.869898°, moving, "standing around".
- `H` = 8: entry 1 at rest, `[6, 0, 8]`, yaw 36.869898°.
- `H` = 9.25: entry 2, fraction 0.25 / 0.5 = 0.5, from `[6, 0, 8]` to
  the bench: `[9, 0, 2]`, yaw `atan2(6, −12)` = 153.434949°.
- `H` = 0.25, across midnight: no entry starts at or before 0.25, so
  entry 3 (from 23) is in force; `e` = `wrap(0.25 − 23)` = 1.25 of 1.5,
  fraction 0.833333, from the bench to `[0, 0, 0]`: `[2, 0, −0.666667]`,
  yaw `atan2(−12, 4)` = −71.565051°.
- `H` = 3: entry 3 at rest, `e` = 4: at `[0, 0, 0]`, an idle holding the
  yaw from the bench to home, −71.565051°.
- `H` = 5: entry 0 begins, asleep at home. Its move runs from home to
  home and has no horizontal direction, so it takes the yaw entry 3 ends
  with: the character keeps facing −71.565051° and does not turn.

Through a moving day, `ext-atmosphere`'s `start_hour` 6 and `rate` 60,
so the hour is `6 + t / 60`. Entry 2's wander ends at `w` = 3600 × (14 −
0.5) / 60 = 810 s (`τ` = 810 mod 601.219157 = 208.780843 s into its
round), at `[7.356050, 0, −5.884451]`: that is `A` for entry 3's move.

- `t` = 96: the hour is 7.6; entry 0's idle ends at its place, so `A` =
  `[0, 0, 0]`, and the pose is the still-hour one, `[2.4, 0, 3.2]`.
- `t` = 195: the hour is 9.25; entry 1's idle ends at `[6, 0, 8]` and
  the wander starts on its centre, the bench, so the pose is `[9, 0,
  2]`, yaw 153.434949°.
- `t` = 210: the hour is 9.5; the move ends and the wander starts, `w` =
  0: on the bench.
- `t` = 600: the hour is 16, `e` = 7, `w` = 3600 × (7 − 0.5) / 60 = 390:
  the wander stands at `[18.258249, 0, −8.581676]`.
- `t` = 1020: the hour is 23 and entry 3 begins at `A`; 1e-6 s earlier
  the wander, at `w` just under 810, stands within 1e-6 m of it.
- `t` = 1050: the hour is 23.5, `e` = 0.5 of 1.5, fraction 1/3 from `A`
  to home: `[4.904034, 0, −3.922968]`, yaw −51.342039°.
- `t` = 1260: the hour is 3; at home, the idle holding the move's yaw,
  −51.342039°.
- `t` = 1380: the hour is 5; entry 0's move has no horizontal direction,
  so it keeps entry 3's −51.342039°.

A backward day, `start_hour` 0 and `rate` −60 (the hour is `wrap(−t /
60)`): at `t` = 30 the hour is 23.5 and the character is at `[4.904034,
0, −3.922968]`, the same pose as at hour 23.5 on the forward day, since
`w` depends on `|rate|` and every day is the same day; at `t` = 0 the
hour is 0, `e` = 1, and it is at `[2.452017, 0, −1.961484]`, walking
home backwards.

The forms turned down, on the same moving day: with the walk on `t`'s
clock (9(a)) and the seam at the walks' ends, the pose at `t` = 1050 is
`[8.563124, 0, −2.381787]`, yaw −74.456378°, and the character reaches
hour 9.5 where the wander stands at `t` = 210, `[8.284170, 0,
−5.093922]`, not on the bench; with the seam at the places (10(a)), it
jumps 5.011729 m at hour 23 under 9(b), and 0.946624 m at hour 23 and
3.873507 m at hour 9.5 under 9(a).

### `ext-crowd`, on its own entity

| Field | Type | Default | Rule |
|---|---|---|---|
| `count` | integer 1..4096 | — (required) | how many members |
| `activity` | string | absent | what they are doing |
| `area` | object | — | the members fill an ellipse; exactly one of `area` and `route` |
| `route` | object | — | the members stand or flow along a polyline |
| `facing` | `"random"` \| `"inward"` \| `"outward"` | `"random"` | `area` only: how members face |
| `seed` | integer 0..2⁵³−1 | `0` | the generator's seed; a writer MUST write it |
| `follows_ground` | boolean | `false` | as `ext-npc`'s, per member |
| `ground_offset` | number, metres | `0` | as `ext-npc`'s |

`area`: `radii`, `[rx, rz]`, two finite numbers in metres, each ≥ 0,
required. `route`: `points`, a list of `[x, y, z]`, default `[]`;
`closed`, boolean, default `false`; `width`, metres ≥ 0, default 0;
`speed`, metres a second, default 0, negative running the route
backwards.

**The body.** A member is drawn with the crowd entity's `shape` or
`mesh_asset` (with its node overrides) and its `material` — the body a
reader without the extension draws once at the origin. Nothing else is
copied: the entity's children are drawn once, posed under the entity
as children always are; its light, audio, behaviors, triggers,
modulations and any `ext-physics` body belong to the entity alone.
Members have no collider, fire no trigger, and have no id; a reader MAY
let a click on a member select the crowd entity. The entity's own
behaviors pose the entity, and the members ride it.

**The draws.** Start PCG32, as `ext-npc` pins it, from `seed`. Draw
`count + 1` numbers, each `next() / 2³²`, in this order: `u₀` first,
then `u₁ … u_count`, one per member, member `i` taking `u_{i+1}` (so
member 0 takes the second draw). The number of draws is the same for
every kind and facing, so switching `facing` or `area` for `route`
reorders nothing.

**Member `i`'s pose** is a local transform under the crowd entity —
position `p_i`, a yaw `ψ_i`, scale 1 — composed with the entity's posed
transform as a child's would be.

- **Area.** `ρ_i = √((i + 0.5) / count)`, `θ_i = i × γ + 2π × u₀` with
  `γ = π(3 − √5)` radians; `p_i = [rx × ρ_i × sin θ_i, 0, rz × ρ_i ×
  cos θ_i]` — `rx` multiplies the X component, `rz` the Z, the sine on
  X as `ext-npc`'s wander writes its targets. `facing` `random`: `ψ_i =
  360° × u_{i+1}`, in [0, 360); `inward`: the yaw of `−p_i`; `outward`:
  the yaw of `p_i`; a member with no horizontal offset (1e-12 m or less)
  faces as `random`.
- **Route.** The segments are `P₀ → P₁ … Pₘ₋₂ → Pₘ₋₁`, and for a closed
  route also `Pₘ₋₁ → P₀`; `L` is the sum of their lengths in three
  dimensions, so a vertical segment has a length. Member `i`'s arc
  length is `s_i = L × (i + u₀) / count + speed × t`, folded into `[0,
  L)` by `s − L × floor(s / L)`: an open route's member that passes the
  last point reappears at the first, and a closed route's comes round.
  The member stands on the first segment whose cumulative end exceeds
  `s_i`, the last if none does, at the matching fraction of it. The
  segment's yaw `ψ_seg` is the yaw of its direction; on a segment with
  no horizontal direction (a horizontal length of 1e-12 m or less), the
  nearest earlier segment's that has one — counting back round the route
  on a closed one, as a patrol's loop does, and back to the first
  segment only on an open one — and with none, 0. The member's yaw is
  `ψ_seg`, plus 180° when `speed` is negative. Its position is offset
  across the route by `(u_{i+1} − 0.5) × width` along `[cos ψ_seg, 0,
  −sin ψ_seg]`, using `ψ_seg` before the 180°; the offset jumps at a
  corner, which is look. With fewer than two points, or `L` of 1e-9 or
  less, every member stands at the first point (or the origin, with
  none) with yaw 0 and no offset.

**A change of `count`** moves every area member, since `ρ_i` depends on
`count`, and every route member, since `s_i` does; each member keeps its
own draw, so its facing (`random`) and its offset across a route stay.
That is accepted under decision 20(a): members have no identity.

**Worked examples**, computed by the same script.

- **The campfire crowd** (12 members, `radii` `[4, 2]`, seed 7). Seed 7
  draws `0xf2393151`, `0x7fbbcd3a`, `0xa3537acf`: `u₀` = 0.946185,
  member 0's draw 0.498959, member 1's 0.637993. Member 0: `ρ` =
  √(0.5 / 12) = 0.204124, `θ` = 340.626669°, at `[−0.270850, 0,
  0.385132]`, facing 179.625375°. Member 1: `ρ` = 0.353553, `θ` =
  478.134433°, at `[1.247115, 0, −0.333430]`, facing 229.677318°.
  Member 11 (draw `0xf7556eb3`) at `[3.135982, 0, 1.172492]`, facing
  347.813044°. With `facing` `inward`, member 0 faces 144.882622° and
  member 1 −75.031426°. With `count` 13, member 0 moves to `[−0.260224,
  0, 0.370023]` and member 1 to `[1.198190, 0, −0.320350]`, facing as
  before.
- **The stall queue** (10 members, open route of 8 m then 6 m, `L` =
  14, `width` 0.6, `speed` 0.5, seed 3). Seed 3 draws `0xc9828f91`,
  `0x741a3050`, `0xc3099bdc`: `u₀` = 0.787148. At `t` = 0, member 0
  has `s` = 1.102008 on the first segment (yaw 90°), offset (0.453525 −
  0.5) × 0.6 = −0.027885 along `[0, 0, −1]`: `[1.102008, 0, 0.027885]`,
  facing 90°; member 1 is at `[2.502008, 0, −0.157119]`; member 9
  (draw `0xb3af32dc`, 0.701892) has `s` = 13.702008, on the second
  segment (yaw 0°) at `[8.121135, 0, 5.702008]`. At `t` = 20 every `s`
  has grown by 10: member 0 is at `[7.972115, 0, 3.102008]`, facing 0°;
  member 9's `s` of 23.702008 folds to 9.702008 — it passed the end and
  came back in at the start — and it stands at `[8.121135, 0,
  1.702008]`.

These are in the crowd entity's frame; the entity's transform carries
them into the world.

### Intake

An implementing authority of `ext-cast` MUST refuse a `SpawnEntity`, a
`ModifyEntity` or a `ModifyWorld` (whose creations carry parts) that
leaves an `ext-cast` block holding: a key the page does not name (in
0.1, `schedule` among them; the 0.1 page says it is 0.2's); a required
field missing or `null` (a relationship's `to` or `kind`, an entry's
`from`); a value of the wrong type or outside its range; a `prominence`
it does not list; a schedule with no entry, entries not strictly
increasing by `from`, a `from` outside [0, 24), an entry with both or
neither of `place` and `position`, a `travel` below 0, or an entry
`walk` that `ext-npc`'s intake would refuse; a relationship whose `to`,
or an entry whose `place`, is the entity itself; a `place` or a `to`
inside a creation's part or an override patch (decision 18). It MUST
also refuse a batch that leaves, whichever of the two the batch changed,
a `schedule` on an entity without an `ext-npc` block (decision 6), or a
readable `schedule` on an entity whose `behaviors` hold an `orbit`, a
`path_follow` or a `bounce` (decision 14). It admits a `travel` longer
than its entry's span, which reads as the span, or as 0 in a schedule of
one entry. It warns on the receipt, and commits: a `place` or a `to`
that a batch's `DeleteEntity` left dangling (on that batch); a schedule
in a world with no `time_of_day` block (it stands at hour 12); a covered
copy missing or untrue (decision 15); long text, as for a budget.

An implementing authority of `ext-crowd` MUST refuse a block holding a
key the page does not name; a missing or out-of-range `count`; a
missing `seed`; both or neither of `area` and `route`; an `area`
without `radii` of two finite numbers; `facing` on a route or a value
it does not list; a radius or a width below 0; a non-finite number. It
MUST also refuse a batch that leaves `ext-crowd` and `ext-npc` on one
entity, whichever of the two the batch changed: a crowd is not a
character. `ext-cast`'s text records beside `ext-crowd` are admitted
(decision 6(c)). Each refusal of either extension carries a JSON
pointer and refuses the whole batch. An authority that implements
neither admits the registered names and carries the blocks unchanged.

### Values a reader cannot read

A reader skips the smallest part that holds what it cannot read, carries
the whole block unchanged, and never fails the package. The rows apply
in table order: a reader drops the entries it cannot read before it
tests the rest for order, as `ext-npc` drops nodes before it checks ids.

| What it meets | What it does |
|---|---|
| `ext-cast` or `ext-crowd` that is not an object | carries it; the entity is drawn as without the extension |
| an unknown key | carries it and ignores it |
| an unknown `prominence` | reads it as absent |
| a relationship it cannot read, or whose `to` does not resolve | skips that relationship |
| a `place` or a `to` on a creation's part, or on an entity carrying `creation_id` (an expanded part) | the reference does not resolve: the place stands in (decision 13), the relationship is skipped |
| a `place` that names the entity itself | the place does not resolve, and stands in |
| an entry it cannot read (no `from`, a `from` outside [0, 24), both or neither place forms, a non-finite number) | drops the entry; the others keep their `from` |
| a schedule that is not a list, that has no entry left, or whose entries left are not strictly increasing | no schedule: the `ext-npc` walk runs |
| an entry `walk` it cannot read | reads it as `{"kind": "idle"}` at the place |
| a `schedule` on an entity without `ext-npc` | runs no schedule; shows the other records |
| a crowd with no readable `count` (absent, 0, negative or not an integer), both or neither of `area` and `route`, an `area` without `radii` of two finite numbers, or a non-finite number | no crowd: the entity is drawn as a plain entity |
| a `count` above 4096 | clamps it to 4096 |
| a `seed` that is not an integer in 0..2⁵³−1 | no crowd, as `ext-npc` treats its seed |
| a `facing` on a route | ignores it; a route faces along itself |
| a `facing` on an area that it does not list | reads it as `random` |
| `ext-crowd` and `ext-npc` on one entity | poses the entity by its walk, and the members ride it |
| a radius or a width below 0 | reads it as 0 |

### References and merges

`ext-cast`'s schema marks `schedule[*].place` and `relationships[*].to`
as `bindable`, so `schema/entity-refs.json` gains two entries with paths
rooted at `ext-cast`, and binding at intake, the merge rewriting of [the
session log](../session.md) ("The merge rules, exactly") and ingestion
validation reach them in every reference that reads the list; the
reference walkers already follow `*` and paths rooted at an extension
key, so the markers need no new walking code. A relationship or a place
written by name binds to the id at intake, and a log never holds the
name. `ext-crowd` holds no reference.

### Time, replay and strict determinism

A schedule is a function of the hour, `rate` and `t`, and a crowd of its
seed and `t`. The generator's draws are integers and identical on every
reader; positions and facings are computed in double precision and
compared within the conformance tolerances, as the motion behaviors'
are. Neither page promises a bit-exact pose, under
[`ext-strict-determinism`](../extensions/strict-determinism.md) or
otherwise. A crowd's generator is its own stream, seeded by its `seed`,
which the strict-determinism page's generator clause already exempts
for extension-seeded streams; that clause names `ext-game` and `ext-npc`
and would name `ext-crowd` too.

## The round trip

What a producer's save cannot carry, under the decisions:

- **A character off its schedule.** A character a producer's runtime
  pushed aside, or sent somewhere on a whim, has no field; on load it
  stands where the hour puts it. A producer that wants a different day
  edits the schedule.
- **A day in progress.** The schedule reads the hour, so a save that
  writes the hour reached as `start_hour` (the environment-state RFC's
  decision 11) resumes every character where it was; at a non-zero
  rate the walks resume too, since a walk's time is then a function of
  the hour. At a still day a walk runs from `t`, which starts again at
  load: a producer keeps a walker where it was by writing the entry
  walk's `phase`, as `ext-npc`'s save does.
- **Members of a crowd.** A producer whose runtime places members its
  own way cannot write those places; on load the crowd reflows by the
  spiral or the route. A producer that adopts this page's placement
  loses nothing.
- **A persona written with a tool's help.** Kept as text, in
  `ext-about`; the record does not say who wrote it (the entry's
  `author.source` does, for the op that wrote it).

## Conformance

None is added by this RFC. The extensions need:

- **A `scheduled` assertion kind**: at a `time_s`, in the world as
  written — its `time_of_day` block, or none, which stands at hour 12 —
  the entry index and its `activity` exactly, whether the character is
  moving, and the position and facing with the `posed` tolerances (1e-4
  m, 1e-3°, yaws compared on the circle). A case that names a `visitor`
  checks an idle turn at a place.
- **A `crowd_member` assertion kind**: at `time_s`, member `i`'s
  position and yaw in the crowd entity's frame, and through
  `posed_origin` its world origin, with the same tolerances; the draws
  themselves exactly.
- **A generator** writing the outcome files from an evaluator written
  from the formulas, as `outcomes/generate-motion.mjs` does for the
  motion behaviors, and **a runner** in each claiming reference.
- **Cases**: the worked examples above, the hour-5 facing among them; a
  single-entry day; an entry in force across midnight; a move clamped to
  its span; a still day and a backward day; a walk sampled at its
  entry's end and start; a dangling place standing in; a place under a
  rotated parent (decision 12b); a crowd of one; an inward and an
  outward crowd; a closed route; a negative speed; a route of one point;
  a `count` change.
- **The round trip and authoring**, for `ext-cast`'s text records and
  relationships: a world whose entities carry the block, folded back to
  itself by every reference; authoring cases in
  `conformance/authoring/cases.json` that spawn, modify, replace and
  clear the block, refuse a misspelt key, a self-relationship, a `to`
  inside a creation's part, and (for 0.2) a `schedule` without `ext-npc`
  and a schedule beside an `orbit`; and merge cases in
  `conformance/merge/` that rewrite a `to` and (for 0.2) a `place`
  through a colliding id.

**What cannot be pinned:** how an activity looks; the members' and the
characters' bodies and their animation; the height of anything under
`follows_ground`, which `ext-npc` already leaves to each reader's
surface; whether a reader of text draws anything; whether a reader eases
the turn on arrival. **A rule for the cases:** none sits exactly on an
entry boundary or a segment's end, where an evaluation in float32 and
one in double can fall on different sides; a case asserts either side.

## What is not here

- **Anything that needs a model.** Writing a persona, inventing a line
  of chatter, deciding what a character does next: a producer may use
  any tool to write the record, and the record is all a reader reads.
- **Events drawn at random.** Nothing happens that the record does not
  hold.
- **Pathfinding.** A move is a straight line, and a route is the
  polyline written; nothing goes round obstacles, as `ext-npc` already
  leaves out.
- **Animation clips and speech.** How sitting, whittling or queuing
  looks, a walk cycle, a voice: the reader's, as `ext-npc` leaves its
  look.
- **Wants, fears and secrets as fields** (decision 5); relationships
  that change in play (decision 17).
- **Calendars.** A day schedule repeats every day; weekdays, seasons and
  dated events wait for a producer and for a calendar in
  `ext-atmosphere`, which its page leaves out too.
- **Crowds with schedules, crowds that mill about, members as
  individuals**, an area filling a street grid, avoidance between
  figures.
- **References inside creation parts** (decision 18), until expansion
  remaps them.
- **A core hour.** Decision 7 reads `ext-atmosphere`'s; a core way to
  read the hour remains that page's open question.

## The cost

- **Spec:** two pages, `spec/extensions/cast.md` and
  `spec/extensions/crowd.md`; two registry entries; the registry bullet
  and the count of proposed extensions in
  [`spec/README.md`](../README.md); under decision 7(a), one sentence of
  the `ext-atmosphere` page amended to name `ext-cast` as a reader of
  the hour; the strict-determinism page's generator clause naming
  `ext-crowd`; `ext-about`'s privacy sentence reaching `ext-cast`'s
  text.
- **Schema:** `schema/extensions/ext-cast.schema.json` with two
  `x-entity-ref` markers, and `schema/extensions/ext-crowd.schema.json`;
  `schema/entity-refs.json` regenerated, and the copy each of the five
  references embeds refreshed and drift-tested. No change to
  `world.schema.json`, to a type or to a fold.
- **Every reference:** two names in the registered list and the tests
  that pin its count; binding and merge rewriting reach the new markers
  through the generated list they already read.
- **A reference that implements `ext-cast`:** a strict validator over
  entities, patches, creation parts and override patches; for 0.2, a
  schedule evaluator that calls `ext-npc`'s walk evaluator — at the
  current walk time, and at two fixed times per entry for the seam
  under decision 9(b).
- **A reference that implements `ext-crowd`:** a placement evaluator,
  `count + 1` draws per crowd and a loop over members; a renderer draws
  `count` copies of one body, which it MAY instance.
- **Conformance:** two assertion kinds, a generator, runners, worlds,
  authoring and merge cases.
- **Producers:** write the records, the at-rest copies, and a `seed`.

## Landing condition

Each extension can land alone. `ext-cast` 0.1 waits for `ext-about` to
be on main, since it defers a persona's prose to that extension's
description; `ext-cast` 0.2 waits for `ext-atmosphere` as well, whose
hour it reads (decision 7(a)); `ext-crowd` waits for neither.

- **`ext-cast` 0.1** (under decision 1b(b): role, prominence, traits,
  relationships) enters the registry as proposed with its page, its
  schema and the regenerated reference list, since a merge must rewrite
  a `to` from the first package that writes one. It needs no evaluator:
  it becomes experimental with the round-trip test, the 0.1 authoring
  cases and the merge case that rewrites a `to` passing in the five
  references.
- **`ext-cast` 0.2** (the schedule) steps the same page when a reference
  evaluates the schedule and the `scheduled` cases pass; the 0.1 cases
  stay required. Cases whose entries walk wait for `ext-npc`'s
  evaluator, and 0.2 is experimental only once they pass too.
- **`ext-crowd` 0.1** enters as proposed with its page and schema, and
  becomes experimental with a reference evaluator and the
  `crowd_member` cases.

Per [CONTRIBUTING](../../CONTRIBUTING.md), each pull request merges
with two implementers' sign-off — today, the reference fold
implementation in `js/` and a renderer. Per [profiles](../profiles.md)
("Extensions"), each extension leaves experimental when two
implementers sign off and a producer ships a package using it.
