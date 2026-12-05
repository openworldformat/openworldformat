# RFC: The non-player character extension (`ext-npc`)

**Status:** proposed (version 0.1), its decisions taken on 2026-12-04.
The normative text is [`spec/extensions/npc.md`](../extensions/npc.md);
this note states the problem, the alternatives and the cost, per
[CONTRIBUTING](../../CONTRIBUTING.md). The maintainer decided all
nineteen points under "The decisions" on 2026-12-04, each as
recommended; the alternatives and their costs stay below as the record,
and the page states the chosen forms. The status stays "proposed" until
a reference implementation and its conformance cases land; the extension
leaves experimental when two implementers sign off and a producer ships
a package using it.

## The problem

A world builder makes non-player characters: a figure that walks a beat
between three points, one that wanders a square, one that stands by a
door and turns to the visitor, and any of them able to talk — a few
lines, a question, two answers. The format holds the figure's body
today: its `name`, its `transform`, a `Capsule` `shape` and a
`material` (or a `mesh_asset`), its `parent`. It holds nothing else:

1. **That the entity is a character.** Being one decides whether it
   walks, faces the visitor, follows the ground, shows a name and can be
   talked to. No field says so.
2. **Its walk.** Idle (stand, turn to the visitor within a radius),
   patrol (points, a speed, a wait at each point, round or back and
   forth) or wander (a centre, a radius, a speed, a wait). The core
   `path_follow` is near a patrol and nothing is near a wander.
3. **What it says.** A dialogue tree — nodes with an id, text, an
   optional speaker and choices that lead to other nodes, a start node,
   and what opens it: a click or the visitor coming near.

So a world saved with characters in it loads back with statues where
they stood. The producer's own runtime walks them with timers, an index
into the patrol and a random wander target, starting from wherever the
character stands; none of that survives the process, and a second reader
has nothing to go on.

## What the extension adds

One block under the `ext-npc` key on an entity: its presence marks the
character; `walk` holds one of `idle`, `patrol` or `wander`;
`follows_ground` and `ground_offset` say whether it stands on the
ground; `dialogue` holds the tree and its trigger. Every field has a
type, a default and a rule on the page. An authoring authority that
implements the extension refuses a malformed block with a JSON pointer,
and one that does not admits the registered name and carries the block;
a reader skips the smallest part it cannot read, carries the block and
draws the body, as the core does for an unknown behavior.

## What it leaves to core

- **The body and the name.** `shape`, `material`, `mesh_asset`, `name`
  and `parent` stay core fields. A reader without the extension draws
  the body where it was saved; nothing about a character is hidden from
  it but the walking and the talking.
- **The other behaviors.** A character's core `behaviors` still apply,
  after the walk; the page forbids only those that would fight it for
  the position.
- **Effects.** A choice that sets state, needs an item, gives one or
  runs an action is not in version 0.1; the core's triggers and host
  actions remain for effects today, on their own events.
- **The visitor.** Where the visitor is comes from the reader, and in a
  recording from `input` entries ([the session log](../session.md)), as
  for the core `proximity` and `click` events.
- **State.** Nothing is written to `state.json` or the log (decision
  3); the `npc.` namespace is reserved.

## The alternatives

1. **A host action in a `start` trigger.** The schema allows it today:
   a trigger `{"on": {"event": "start"}, "action": {"action": "host",
   "name": "npc", "args": {…}}}` with the walk and the whole tree in
   `args`, and the producer making the entity a character on load. No
   registry entry, no page. Rejected as the home: being a character is
   a property of the entity, not an event, and the core says a reader
   skips an action it does not know — so the only way to find out an
   entity is a character is to know one producer's private action name.
   No second reader can implement an unnamed action, Strict Mode has
   nothing to admit or check, and the format would hold a contract
   nobody wrote down. It also leaves the walk's relation to time
   unstated, which is the hard part.
2. **Core fields.** A `npc` field on `WorldEntity` in the schema, with
   conformance worlds in the same pull request. The end state if
   characters prove general, and not now: a core change bumps the schema,
   lands in five references at once and needs two implementers' sign-off
   before merge, and the format's discipline is to add a core field when
   a second producer needs it. An extension reserves the name, lets one
   producer ship, and can be promoted with its tables intact.
3. **A patrol as `path_follow`.** Write a patrol as the core behavior —
   waypoints, a speed, `loop` or `ping_pong`, `orient_to_path` — and add
   only the marker and the dialogue here. A reader without the extension
   would then see the character move. It loses the wait at each point
   (and with it the producer's patrol, which stops at every point), a
   `phase` to resume from, and the yaw-only facing (an `orient_to_path`
   character on a slope tips over), and does nothing for wander or
   idle. Decision 2 records it.
4. **Stateful walks.** Keep the producer's runtime as it is — timers, a
   current index, a random target — either as presentation nobody
   records or as runtime state with sampled poses in the log, as
   `ext-physics` treats a rolling body. Decision 1 records both against
   a walk that is a function of time.
5. **A block on the entity, walks as functions of time, a declarative
   tree** (chosen). The block marks the character and holds the walk and
   the tree; patrol and wander are pure functions of `t` (wander through
   a seeded generator, in a round of bounded length), so a seek lands
   where the clock says and two readers agree within the conformance
   tolerance; `phase` lets a producer save a character mid-round and
   reload it there.

## The round trip

What a producer's save cannot carry, under the decisions taken, and
what follows:

- **A character off its path.** The page's pose is a function of `t`;
  a character a producer has pushed aside, or one its runtime started
  from wherever it stood, has no field. On save the producer writes the
  `phase` whose pose is nearest; on load the character stands on its
  path, not where it was.
- **The current wander target and the time left on a wait.** A wander
  is its seed and its round; a producer whose runtime draws targets its
  own way cannot write the target it was heading for. Only a producer
  whose runtime is the page's seeded round resumes a wanderer exactly,
  through `phase`; any other reloads it somewhere on the round.
- **Where a conversation had got to.** Not stored (decision 3); every
  conversation opens on `start` after a load.
- **Smaller mappings.** The producer's one trigger radius is
  `max_distance` for a click and `radius` for proximity; a single
  wander wait `w` is written `[w, w]`; node ids are strings; a
  dialogue with no node is not written at all.

So the chosen form costs a producer its live walk state; it buys a
walk that two readers place alike and that a seek and a replay
reproduce. A producer that adopts the page's walks as its runtime loses
nothing on the round trip but the off-path pose.

## The decisions

The maintainer decided all nineteen on 2026-12-04, each as it was
recommended: every recommendation was taken, and the page states the
chosen forms. The alternatives and their costs are kept as the record
of what was weighed. The first four shape the extension; the rest are
smaller.

### The four that shape it

**1. How does a walk relate to time?** The core says each of its
`behaviors` "is a function of folded time" ([the world
document](../world.md), "Behavior and triggers"). That rule binds the
core `behaviors` array, not an extension block: `ext-physics` keeps a
rolling body's path as runtime state. Whether to apply it to the walk
was the choice.

- (a) **Presentation**, like a host action a reader does not know: the
  producer's runtime stays; nothing is recorded. Cost: two readers put a
  character in two places, and a seek or a replay somewhere else again.
  A package declaring
  [`ext-strict-determinism`](../extensions/strict-determinism.md) could
  still carry it only if the walk were stepped at that extension's
  pinned tick and drew from its generator — a rule this page would have
  to write, and which nothing outside a strict package follows.
- (b) **A pure function of `t`**: patrol from its points, speed, waits
  and `phase`; wander from a seed, in a round of a stated number of legs
  (decision 4). Cost: the producer rewrites its stepped walk; a reader
  evaluates up to `legs` legs (a table it may keep); a wander repeats
  every round; the live walk state is lost on save ("The round trip").
  Gains: seek, semantic replay and two readers agreeing within
  tolerance — no bit-exact pose, which the core promises nowhere for
  floats.
- (c) **Patrol as (b), wander as (a).** Cost: half of (b)'s work, and a
  second class of walk that a seek, a replay and a second reader cannot
  place.
- (d) **Runtime state, as `ext-physics`**, with an optional `ext-npc`
  op kind carrying sampled poses so a device can scrub a recording.
  Cost: the authored transform is the only pose in the document; live
  readers do not agree on where a character is; a recording that wants
  agreement grows by a pose per character at up to 10 Hz; a reader
  without the op places characters wherever it likes on replay.

**Decided (2026-12-04):** (b), a pure function of `t`. A character is
part of the scene every visitor sees and a proximity dialogue opens by
where it stands, so readers that disagree on its position disagree on
what happens; (b) costs the producer once, (d) costs every recording,
and the wander's bound (decision 4) makes (b)'s evaluation cost fixed.
(a), (c) and (d) are turned down for the costs above.

**2. Is patrol its own definition, or core `path_follow`?**

- (a) **Core `path_follow` grows what a patrol needs**: `wait`,
  `phase`, and a yaw-only facing (say `orient_to_path: "yaw"`). Cost: a
  core change — the schema, the proposed motion-behaviors text and its
  conformance cases, five references — for one producer, and the
  motion-behaviors RFC reopened before its sign-off. Gain: readers
  without the extension see the character walk; any moving thing gets a
  wait.
- (b) **Core `path_follow` on the entity, the block adding waits.**
  Cost: a reader without the extension draws the walk without its
  waits, so two readers disagree on the position.
- (c) **Its own definition, aligned with `path_follow`**: the same
  legs, `loop`, `ping_pong` and `once`, a negative speed running
  backwards, nothing done with fewer than two points, and the arriving
  leg at an instant on a point. The price of (c): waits and `phase`,
  which `path_follow` lacks; a yaw-only facing where `orient_to_path`
  faces in three dimensions; a leg with no horizontal direction facing
  as the leg before it, where `path_follow` leaves the rotation as the
  behaviors before it left it on a segment of no length and tips the
  entity up or down on a vertical one; and a still body for a reader
  without the extension. A speed of 0 is aligned: both stand on the
  first point facing the first leg.

**Decided (2026-12-04):** (c), a definition of this extension aligned
with `path_follow` wherever they overlap. (a) is turned down for now and
taken when a second producer wants a wait on a path — then a patrol
becomes `path_follow` with `wait` and the page points to it; (b) is
turned down because two readers would disagree on the position.

**3. Where does dialogue progress live during play?**

- (a) **Not stored.** Every conversation opens on `start`. Cost: a
  world cannot remember that the visitor heard the ferry directions;
  a save game holds no conversation.
- (b) **Declared state** under [the state document](../state.md),
  keyed by entity id (`npc.12.node`) since names change on merge. Cost:
  every choice is a `state` op through the authority; the page must say
  what a stored node that no longer exists means; and state is one per
  world, "the score every visitor sees", so progress per visitor needs
  more than world state — a key per actor, or a new mechanism.
- (c) **A history op kind** (`{"ext-npc": {"said": …}}`), as
  `ext-game` makes moves ops. Cost: the most machinery for a need nobody
  has stated.

**Decided (2026-12-04):** (a), not stored; every conversation starts
over. The `npc.` state namespace stays reserved for (b), when a producer
asks for remembered conversations; (c) is turned down.

**4. How is a wander's evaluation bounded?** Walking legs from 0 grows
with `t` and `phase` — a `phase` of 1e7 is a million legs at the
defaults — and [security](../security.md) asks loaders to defend
against resource exhaustion.

- (a) **A round of `legs` legs** (2..1024, default 64) that ends on the
  centre and repeats. Cost: a wander repeats, about every ten minutes
  at the defaults (601 s in the page's example); one more field. Gain:
  at most `legs` legs for any `t`, without a cache.
- (b) **A minimum leg time.** Cost: bounds the legs per second, not the
  total; a world open for a day still walks tens of thousands of legs
  unless the reader caches.
- (c) **A cap on `phase`**, with readers caching from load. Cost: a
  long-open world still grows; seeking far ahead is linear.

**Decided (2026-12-04):** (a), a repeating round of legs; only a repeat
bounds the cost for every `t`. (b) and (c) are turned down for the costs
above.

### The smaller ones

Each decided on 2026-12-04 as recommended; after "Not" follows the
alternative turned down and its cost.

5. **Dialogue trigger.** Decided: the core `click` and `proximity`
   shapes (`max_distance`, `prompt`; `radius`) — one vocabulary and a
   reader's existing code; a proximity dialogue opens once per approach,
   stated on the page. Not a field of its own, which would cost a second
   vocabulary for the same two events, with `radius` a click distance in
   one case and an approach distance in the other.
6. **Idle turn.** Decided: a rule of this extension, yaw within a
   radius. Not core `look_at` with a visitor target, which would cost a
   core change — a reserved target, how it binds and merges, what a
   headless fold does with it — for a behavior that turns the whole body
   and has no radius; the core has no visitor to target,
   `avatar.model_entity` is the nearest hook, and nothing says it moves
   with the visitor.
7. **Ground.** Decided: the reader's own walkable surface — readers
   agree on the map position and may differ in height. Not a ground
   marker with a stated ray cast, which would cost the geometry of every
   shape and mesh in the cast, the physics extension's territory; and
   not dropping ground following, which would cost the wander, whose
   height has no points to bake it into.
8. **Core behaviors on a moving character.** Decided: `orbit`,
   `path_follow` and `bounce` are forbidden. Not allowing `bounce`,
   which would cost a height set from a fixed `surface_y` fighting the
   walk and the ground.
9. **How others read a walked entity.** Decided: a `look_at` target,
   `aim_entity` and `focus_entity` see the walk, an `orbit` centre does
   not, children ride it — as `ext-cinematography` reads a `LookAt`
   target with its track. Not every reference reading the authored pose,
   which would cost a camera aimed at a walking character looking where
   it stood at load.
10. **A walk and a cinematography track on one entity.** Decided: the
    walk applies to the sampled pose and replaces what it sets; a writer
    SHOULD NOT key what the walk replaces. Not forbidding the two
    together, which would cost a keyed scale — a character that breathes
    — riding a walk.
11. **A conversation and the walk.** Decided: the walk does not stop (a
    reader may hold the drawn pose). Not a stored pause, which would
    cost the pose its being a function of `t`, through state that
    decision 3 declines to store.
12. **The wander's seed under strict determinism.** Decided: its own
    stream, as `ext-game` does, with a sentence added to the
    [`ext-strict-determinism`](../extensions/strict-determinism.md) page
    saying its generator clause covers draws whose number or order
    depends on what happens while the world runs, not a stream an
    extension states and seeds itself. Not a stream derived from
    `package.json`'s `seed`, which would cost a character walking
    differently in a strict package than outside one.
13. **The seed's default.** Decided: writers MUST write `seed`, and
    absent reads as 0. Not the entity's id, which would cost a wanderer
    that walks differently after a merge reallocates ids, and one whose
    id is local to its creation's part.
14. **`phase`.** Decided: kept, so a save resumes mid-round. Not
    starting every round at load, which would cost every saved character
    a jump to the round's start when the world loads.
15. **Facing.** Decided: a yaw-only turn that replaces the authored
    rotation — one rule, as `look_at` replaces; a leaning body leans in
    a child. Not the yaw composed onto the authored pitch and roll,
    which would cost a second facing rule beside `look_at`'s and an
    authored lean carried round in a way the page would have to pin.
16. **An empty block.** Decided: idle with the default radius, turning
    to visitors — the producer's idle character turns. Not a character
    that stands still until given a walk, which would cost the commonest
    character a walk written out in full.
17. **More than one visitor.** Decided: an idle character faces the
    nearest, ties to the `actor` string first in code-point order. Not
    the first visitor to arrive, which would cost the turn a dependence
    on state: who arrived first.
18. **A click on a character with core `click` triggers.** Decided: both
    fire; the dialogue does not take the click. Not the dialogue taking
    the click, which would cost an entity's own click triggers — a door,
    a score — firing no more once it is given a dialogue.
19. **The defaults.** Decided as listed: idle radius 10 m, patrol wait 1
    s (the producer's values) and wander radius 8 m; patrol speed 1.4
    m/s, wander speed 1.0 m/s, wander wait 1 to 3 s, `legs` 64, wander
    centre at the authored position, `follows_ground` false,
    `ground_offset` 0, trigger `click` with the core's 5 m. A default is
    contract once a package relies on it.

## The cost

A namespace on entities, no op kind, no state, no schema bump: a reader
without the extension draws the body, as it does now. A reader that
claims the extension evaluates two walks that are functions of `t` (one
with a 32-bit generator it may already have for `ext-game`, at most
`legs` legs a round), a yaw toward the visitor, and a dialogue tree; an
authoring authority that implements it validates one block with JSON
pointers. A producer pays the most: under decision 1 it rewrites a
stepped walk as a function of `t` and gives up its live walk state on
save. The page names the conformance it will need — poses at stated
times with the core motion assertion kinds, nodes reached after stated
choices — and the extension becomes experimental when a reference and
those cases land.
