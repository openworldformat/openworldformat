# The non-player character extension (`ext-npc`), version 0.1

**Status: proposed.** This page reserves the name and states the shape.
No reference evaluates a walk or runs a dialogue yet and no conformance
case pins one; the extension becomes experimental with a reference
implementation and outcome assertions, and leaves experimental when two
implementers sign off and a producer ships a package using it
([CONTRIBUTING](../../CONTRIBUTING.md), [the registry](registry.json)).
The RFC is [`rfcs/ext-npc.md`](../rfcs/ext-npc.md).

This page states the decisions of the RFC, taken on 2026-12-04; the
RFC keeps the alternatives that were turned down, with their costs, as
the record. The status stays proposed until those steps are done.

A world builder places characters that walk a beat, wander a square or
stand and turn to the visitor, and that talk when spoken to. The core
format holds the body of such a character — its `name`, its
`transform`, its `shape`, `material` or `mesh_asset`, its `parent` —
but nothing that marks it as a character, nothing that holds its walk
and nothing that holds what it says. A saved world loads it back as a
statue. This extension adds those three things to the entity.

Everything the extension adds rides under the `ext-npc` key on an
entity, so the core rule — ignore what you do not understand and never
reject a package for it — makes a character harmless to any conforming
reader: a reader without the extension draws the body where it was
saved, and a reader with it walks it and lets the visitor talk to it.
A package carrying the block lists `ext-npc` in `package.json`'s
`extensions` ([the package](../package.md), "Exports from other
systems").

## What it adds

### The block, on an entity

```json
{"id": 12, "name": "Mara", "parent": 3,
 "transform": {"position": [4.0, 0.9, -2.0]},
 "shape": {"Capsule": {"radius": 0.3, "half_length": 0.6}},
 "material": {"color": [0.55, 0.35, 0.25, 1.0]},
 "ext-npc": {
   "walk": {"kind": "patrol", "points": [[4, 0.9, -2], [4, 0.9, 6], [-3, 0.9, 6]],
            "speed": 1.2, "wait": 1.0, "mode": "ping_pong"},
   "follows_ground": true, "ground_offset": 0.9,
   "dialogue": {
     "start": "hello",
     "trigger": {"event": "click", "max_distance": 3.0, "prompt": "Talk"},
     "nodes": [
       {"id": "hello", "text": "Evening. Looking for the ferry?",
        "choices": [{"text": "Yes, where is it?", "next": "ferry"},
                    {"text": "Just walking.", "next": null}]},
       {"id": "ferry", "speaker": "Mara", "text": "Down the steps, past the lanterns."}]}}}
```

The entity's `name` is the character's name; its body is its core
shape, material or mesh. The block's presence is what makes the entity
a non-player character: `{"ext-npc": {}}` is a character that stands
and turns to the visitor ("Idle" below), with nothing to say.

| Field | Type | Default | Rule |
|---|---|---|---|
| `walk` | object | `{"kind": "idle"}` | how the character moves: one of the kinds under "The walk" |
| `follows_ground` | boolean | `false` | whether the walk's height follows the ground under the character ("The ground") |
| `ground_offset` | number, metres | `0` | the height of the entity's origin above the ground while `follows_ground` is true — `half_length + radius` for a core `Capsule`, whose origin is its centre |
| `dialogue` | object | absent | what the character says ("The dialogue"); absent, it says nothing |

A field whose value is `null` reads as absent, here as in the core,
which compares an absent field and `null` as equal ([the session
log](../session.md), "The fold is total") and types its optional fields
to admit `null`; an authority admits it, and a required field that is
`null` is missing. A choice's `next` is no exception: absent and `null`
both end the conversation.

The block is document state: it reaches `manifest.json`, an edit changes
it as it changes any entity field (`ModifyEntity` with the block in the
patch replaces the block whole), and a viewer reads every character from
the head alone.

A block on a part of a creation rides every copy: an instance expands
the creation into parts named `<instance>/<part>` ([the world
document](../world.md), "Reuse: creations and instances"), and each part
that carries the block is a character, its points and centre in that
part's parent frame; copies with one `seed` wander the same round.

### The walk

A walk is an object whose `kind` names it:

| Field | Type | Default | Rule |
|---|---|---|---|
| `kind` | `"idle"` \| `"patrol"` \| `"wander"` | — (required) | which walk; the fields beside it are that kind's |

**Patrol and wander are pure functions of time; idle only turns.** A
reader MUST evaluate `patrol` and `wander` from `t`, the seconds of
folded time since load, as the core motion behaviors are evaluated ([the
world document](../world.md), "The motion behaviors", itself proposed):
the pose at `t` MUST NOT depend on the frames drawn before it, so a seek
lands where the clock says and two readers agree within the conformance
tolerance. `idle` moves nothing; it turns toward where the visitor is.
You SHOULD evaluate in double precision, summing in the order this page
writes the sums.

**What the walk sets.** `patrol` and `wander` replace the entity's
position, in its parent frame, and its rotation, with the turn about the
parent's +Y that points the entity's local +Z along the way it is going:
with `d` the horizontal part `[dx, 0, dz]` of that direction, the turn
is `atan2(dx, dz)`. A leg whose vector, end minus start in metres, has a
horizontal length of 1e-12 or less has no facing of its own; each walk
says what the character faces then. `idle` replaces the rotation alone,
the same way, toward the visitor. Wherever this page says a character
holds with "the authored rotation", the rotation is the one in its
`transform`.

**The walk and the core behaviors.** The walk applies first; the
entity's core `behaviors` then apply in array order from the pose the
walk left, as they do from an authored transform: `spin`, `swing`,
`pulse` and `bob` ride a walked pose, and `look_at` replaces its
rotation. A writer MUST NOT give a character with a `patrol` or `wander`
walk `orbit` or `path_follow`, which replace the position, or `bounce`,
which replaces its Y.

**How others read a walked entity.** Its children compose through its
walked pose, as through any posed parent. Another entity's `look_at`
target, and an `ext-cinematography` `aim_entity` or `focus_entity`, is
read with its walk applied, as a `LookAt` target is read with its track
sampled ([`ext-cinematography`](cinematography.md)); an `orbit` centre
is read at its authored position, without its walk, as the core reads
it.

**The walk and a track.** On an entity that also carries an
`ext-cinematography` track, the walk applies to the sampled local pose,
before the behaviors, as the behaviors apply after the track: a `patrol`
or `wander` replaces the keyed translation and rotation, an `idle` the
keyed rotation, and keyed scale rides. A writer SHOULD NOT key what the
walk replaces.

#### Idle

```json
{"kind": "idle", "radius": 10.0}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `radius` | number, metres | `10` | while a visitor's position, as an `input` entry carries it, is within this distance of the entity's origin, the character faces that visitor; 0 or less never turns |

The character stands at its authored transform. While a visitor is
within `radius`, its rotation is the turn about the parent's +Y that
points local +Z at the nearest visitor, in the parent frame, by the rule
under "What the walk sets"; of visitors at the same distance, the one
whose `actor` string — as the session log's `input` entries carry it
([the session log](../session.md)) — sorts first in code-point order. A
visitor whose horizontal distance from the entity is 1e-12 or less, a
visitor outside the radius, and a reader with no visitor (a headless
fold, a thumbnail) give the authored rotation. The turn is immediate in
the pose; a reader MAY ease the turn it draws, which is presentation and
never part of the pose.

#### Patrol

```json
{"kind": "patrol", "points": [[0, 0, 0], [6, 0, 0], [6, 0, 6]],
 "speed": 1.4, "wait": 1.0, "mode": "loop", "phase": 0.0}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `points` | list of `[x, y, z]` | `[]` | the points the character walks between, absolute, in the parent frame |
| `speed` | number, metres a second | `1.4` | walking speed on every leg; a negative speed runs the round backwards, as `path_follow`'s does |
| `wait` | number, seconds | `1` | how long it stands at each point it reaches; less than 0 reads as 0 |
| `mode` | `"loop"` \| `"ping_pong"` \| `"once"` | `"loop"` | `loop` walks from the last point back to the first; `ping_pong` turns at each end and walks back; `once` walks to the last point and stays there |
| `phase` | number, seconds | `0` | added to the round's time — where in its round the character is at load |

A patrol is `path_follow`'s path, walked with a wait at each point and a
yaw-only facing. With no wait and no `phase` it puts the character where
a `path_follow` with the same points, speed and mode puts it, and faces
it the horizontal way an `orient_to_path` one faces under an upright
parent — except on a leg with no horizontal direction, where the
character faces as the leg before it, and `path_follow` leaves the
rotation as the behaviors before it left it on a segment of no length,
and tips the entity up or down on a vertical one.

**The legs.** For `loop`, `P₀ → P₁, …, Pₙ₋₂ → Pₙ₋₁, Pₙ₋₁ → P₀`; for
`ping_pong`, `P₀ → P₁, …, Pₙ₋₂ → Pₙ₋₁` and then `Pₙ₋₁ → Pₙ₋₂, …, P₁ →
P₀`; for `once`, `P₀ → P₁, …, Pₙ₋₂ → Pₙ₋₁`. With `v = |speed|`, leg `j`
of length `Lⱼ` takes `dⱼ = Lⱼ / v` seconds, and the character then
stands `wait` seconds at its end point. Leg `j` starts at `aⱼ` and ends
at `eⱼ = (aⱼ + dⱼ) + wait`, with `a₀ = 0` and `aⱼ₊₁ = eⱼ`; the round's
duration `T` is the last leg's end.

**The pose.** With `σ = −1` when `speed` is below 0 and `+1` otherwise,
the round's time is `τ = σ × t + phase`, reduced to `[0, T)` by `τ mod
T` for `loop` and `ping_pong`, and clamped to `[0, T]` for `once`. The
character is on the first leg whose end `eⱼ` is at least `τ`, the last
leg if none is: walking, at fraction `(τ − aⱼ) / dⱼ` from its start to
its end; or standing on its end point once `τ − aⱼ` reaches `dⱼ`, and on
a leg with `dⱼ` of 0. It faces `σ` times leg `j`'s direction, walking
and waiting. On a leg with no horizontal direction it faces as the
nearest leg before it with one — counting back round the cycle for
`loop` and `ping_pong`, and back to `P₀` only for `once` — and with no
such leg, the authored rotation. So at `τ = 0` the character stands on
`P₀`, starting its first leg; at an instant on a point with no wait it
is on the leg arriving there, as `path_follow` is on the segment ending
there.

**When it does nothing or holds.** These apply in order. With fewer than
two points the walk does nothing and the character stands at its
authored transform, as `path_follow` does. Otherwise, a `speed` of 0
computes no round: the character stands on `P₀` facing as it faces on
its first leg with `σ = +1`, as `path_follow` at a speed of 0 stands on
its first waypoint facing its first segment. Otherwise, at a non-zero
speed, a path of no length (the legs' lengths sum to 1e-9 or less, or
overflow), or a round whose duration `T` is 1e-9 or less or overflows,
holds the character on `P₀` with the authored rotation.

**A worked example.** The loop above: legs of 6, 6 and 8.485281 m take
4.285714, 4.285714 and 6.060915 s, so the round is `T` = 17.632344 s. At
`t` = 5 the character stands on `[6, 0, 0]`, 0.714286 s into the 1 s
wait after its first leg, facing +X (90°). At `t` = 12 it is 1.428571 s
into the third leg, at fraction 0.235702, on `[4.585786, 0, 4.585786]`,
facing −135°. With `wait` 0 and `t` = 6 / 1.4 it is on the first leg at
its end, `[6, 0, 0]`, facing 90°, not on the second.

#### Wander

```json
{"kind": "wander", "center": [0, 0, 0], "radius": 8.0, "speed": 1.0,
 "wait": [1.0, 3.0], "seed": 12, "legs": 64, "phase": 0.0}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `center` | `[x, y, z]` | the authored position | the middle of the ground it wanders, in the parent frame |
| `radius` | number, metres | `8` | how far from `center` it goes, measured horizontally |
| `speed` | number, metres a second | `1.0` | walking speed |
| `wait` | `[min, max]`, seconds | `[1, 3]` | each stop lasts a time drawn in this range; values below 0 read as 0, then a `max` below `min` reads as `min` |
| `seed` | integer 0..2⁵³−1 | `0` | the generator's seed; a writer MUST write it |
| `legs` | integer 2..1024 | `64` | the legs in one round; the wander repeats after them |
| `phase` | number, seconds | `0` | added to `t` — where in its round the character is at load |

A wander is a round of `legs` legs, each a walk in a straight line
followed by a wait, that starts and ends on `center` and repeats. Start
the generator from `seed` at every round: `p₀ = center`, and for leg `k
= 0, 1, …, legs − 1` draw three numbers, in this order, each `next() /
2³²`: `u₁`, `u₂`, `u₃`. Leg `k`'s target is `qₖ = center + radius × √u₂
× [sin(2πu₁), 0, cos(2πu₁)]`, except that the last leg's target is
`center`; the leg takes `dₖ = |qₖ − pₖ| / speed` seconds and its wait is
`wₖ = min + (max − min) × u₃`; and `pₖ₊₁ = qₖ`. Leg `k` starts at `aₖ`
and ends at `eₖ = (aₖ + dₖ) + wₖ`, with `a₀ = 0`; the round lasts `T`,
the last leg's end. With `τ = (t + phase) mod T`, in `[0, T)`, the
character is on the first leg whose end is at least `τ`, the last if
none is, placed as on a patrol's leg. It faces leg `k`'s direction,
walking and waiting; on a leg with no horizontal direction, as the
nearest leg before it with one, counting back round the round, and with
none, the authored rotation. A reader evaluates at most `legs` legs for
any `t`, and MAY keep the round as a table.

A `radius` or a `speed` of 0 or less, or a round whose duration `T` is
1e-9 or less or overflows, holds the character on `center` with the
authored rotation.

The generator is PCG32, the XSH RR 64/32 generator of the PCG reference
implementation with `initseq` 0, the same that
[`ext-game`](game.md)'s `snake` rule set pins with its test vectors:

```
mul   = 6364136223846793005          inc = 1        (all arithmetic mod 2⁶⁴)
seed: state = 0; state = state × mul + inc; state = state + seed; state = state × mul + inc
next: old = state; state = old × mul + inc
      x = ((old >> 18) xor old) >> 27, as 32 bits;  rot = old >> 59
      out = (x >> rot) | (x << (32 − rot)), as 32 bits
```

**A worked example.** The wander above. Seed 12 draws `0x51af0a5e`,
`0x3a589a59`, `0x327eaf42` for leg 0: its target is `[3.465115, 0,
−1.606085]`, 3.819231 m away, so it walks 3.819231 s and waits 1.394491
s, ending at 5.213722 s. Leg 1 draws `0x07ccea1d`, `0x431cb247`,
`0x26af32c8`: target `[0.779423, 0, 4.021259]`, 6.235377 s of walking.
At `t` = 10 the character is 4.786278 s into leg 1, on `[1.403577, 0,
2.713466]`, facing −25.513154°. The round of 64 legs lasts 601.219157 s.

### The ground

The format has no ground. While `follows_ground` is true, a reader that
has a walkable surface of its own — the one it walks the avatar on —
sets the entity's origin to `ground_offset` metres above that surface
under the position the walk gave, and a reader without one uses the
walk's height. The horizontal pose is the walk's either way, so two
readers agree on where a character is on the map and MAY differ on how
high it stands. While `follows_ground` is false, the height is the
walk's.

### The dialogue

```json
"dialogue": {
  "start": "hello",
  "trigger": {"event": "proximity", "radius": 4.0},
  "nodes": [{"id": "hello", "speaker": "Mara", "text": "Mind the steps.",
             "choices": [{"text": "Which steps?", "next": "steps"}]},
            {"id": "steps", "text": "The ones by the water."}]}
```

| Field | Type | Default | Rule |
|---|---|---|---|
| `start` | string | the `id` of the first node as written | the node a conversation opens on |
| `trigger` | object | `{"event": "click"}` | what opens it (below) |
| `nodes` | non-empty list of nodes | — (required) | what the character can say |

The trigger, in the core's shapes for these two events ([the world
document](../world.md), "Behavior and triggers"):

| Field | Type | Default | Rule |
|---|---|---|---|
| `event` | `"click"` \| `"proximity"` | `"click"` | what opens the conversation |
| `max_distance` | number, metres | `5` | `click` only: the visitor clicks the entity from within this distance of its origin |
| `prompt` | string | absent | `click` only: the hint shown while the entity is in reach, as the core's |
| `radius` | number, metres | `5` | `proximity` only: the visitor comes within this distance of the entity's origin |

A node:

| Field | Type | Default | Rule |
|---|---|---|---|
| `id` | string | — (required) | names the node; unique in the dialogue |
| `text` | string | — (required) | what is said, as plain text |
| `speaker` | string | absent | who says it; absent, a reader MAY show the entity's `name` |
| `choices` | list of choices | `[]` | what the visitor can answer; none, the conversation ends once the node is read |

A choice:

| Field | Type | Default | Rule |
|---|---|---|---|
| `text` | string | — (required) | the answer, as the visitor sees it |
| `next` | string or `null` | `null` | the node it leads to; `null` ends the conversation |

A `click` trigger opens the conversation on `start` when the visitor
clicks the entity from within `max_distance`. A `proximity` trigger is a
level with a latch: the conversation opens on `start` whenever the
visitor is within `radius` and it has not opened since the visitor was
last outside `radius` — so it opens at load for a visitor who starts
inside, and when a walking character reaches a visitor who stands still
— unlike a core `proximity` trigger, which fires every `cooldown` while
the visitor stays. Both distances run from the visitor's position, as an
`input` entry carries it, to the character's origin where its walk has
put it. Whether an open conversation ends when the visitor leaves is the
reader's. A click that opens a conversation also fires the entity's core
`click` triggers; the dialogue does not take the click. Choosing a
choice shows its `next` node, or ends the conversation. How the
conversation is drawn — a bubble, a panel, a voice — is the reader's.

Where a conversation has got to is not part of the world: it is not
written to the document, the state or the log, and every conversation
opens on `start`. The `npc.` state namespace is reserved for a later
version that stores it.

A conversation does not stop the walk: the pose stays the walk's at `t`.
A reader MAY hold the drawn character where it stood while a
conversation is open, and MUST draw it at the walk's pose at the current
`t` once the conversation ends.

## Intake and values a reader cannot read

**Intake.** An authority that implements this extension reads the block
strictly, as `ext-cinematography`'s strict authoring reads its tracks:
it MUST refuse a `SpawnEntity`, a `ModifyEntity` or a `ModifyWorld`
(whose creations and instance overrides carry entity fields) that leaves
an `ext-npc` block holding a key this page does not name or a field of
another walk kind or of the other trigger event; a required field
missing or `null` — a walk's `kind`, a node's `id` or `text`, a choice's
`text` — or a wander without `seed`, which a writer MUST write; a value
of the wrong type or outside its stated range; or a value this page
reads as something else — a patrol `wait` below 0, a wander `wait` with
a value below 0 or a `max` below its `min`, a `legs` outside 2..1024, a
`kind`, `mode` or `event` this page does not list, a `dialogue` with no
node, two nodes of one `id`, a `start` or a `next` that names no node.
It MUST also refuse a batch that leaves an `orbit`, `path_follow` or
`bounce` among the `behaviors` of an entity whose block has a `patrol`
or `wander` walk, whichever of the two the batch changed. Each refusal
carries a JSON pointer to the offending field and refuses the whole
batch. A value with a stated meaning of its own is admitted: a `speed`
of 0, a negative patrol `speed`, an idle `radius` of 0 or less (it never
turns), a wander `radius` or `speed` of 0 or less (it holds on
`center`), fewer than two patrol points (the walk does nothing), and a
trigger `max_distance` or `radius` of 0 or less, for which the core
states nothing on its own `click` and `proximity` events: "within" is at
most that distance, so 0 opens the conversation only for a visitor at
the character's origin and a negative distance never opens it. A
producer MUST NOT write any value intake refuses. An authority that does
not implement the extension admits the registered name and carries the
block unchanged ([profiles](../profiles.md), "Extensions"), as the five
references do today.

**Reading.** The extension never makes a package unreadable, as the core
never does for an unknown behavior or action ([the world
document](../world.md), "Behavior and triggers"). A reader that knows
the extension and meets a value it cannot read skips the smallest part
that holds it, carries the whole block unchanged, and draws the body.
The rows apply in table order: a reader drops the nodes and choices it
cannot read before it checks ids and `start`.

| What it meets | What it does |
|---|---|
| `ext-npc` that is not an object | carries it; the entity is not a character |
| a `walk` that is not an object, with no `kind`, or with a `kind` it does not know | no walk: the character stands at its authored transform and does not turn |
| a walk field of the wrong type, or not finite (a reader may parse `1e400` as infinity) | no walk, as above — the rule for a core behavior with a non-finite field |
| a `mode` it does not know | reads it as `loop`, as `path_follow` reads an unknown mode |
| a `legs` outside 2..1024 | clamps it to that range |
| a `seed` that is a number but not an integer in 0..2⁵³−1 (`12.5`, `−1`, `2⁶⁰`) | no walk, as for a walk field of the wrong type |
| a node with no string `id`, or without `text`, and a choice without `text` | the dialogue runs without that node or choice |
| a node's `choices` that is not a list | the node has no choices |
| a `dialogue` that is not an object, whose `nodes` is not a list or leaves no node it can read, with two nodes of one `id`, or whose `start` names no node it can read | no dialogue; the walk still runs |
| a `next` that names no node | the choice ends the conversation |
| a `trigger` that is not an object, or an `event` it does not know | the default, `click` with its defaults |
| a known `event` with a field it cannot read | reads that field as its default |
| a field of the other event (`radius` on a `click`) | ignores it |
| a field this page does not name | carries it and ignores it |

## Time, replay and strict determinism

`patrol` and `wander` are functions of `t` and, for `wander`, of its own
seed; `idle` only turns, toward the visitor. The generator's draws are
integers and identical on every reader; the poses are computed in double
precision and, like the core motion behaviors', compared within the
conformance tolerance. This page promises no bit-exact pose, under
[`ext-strict-determinism`](strict-determinism.md) or otherwise: the walk
uses `sin`, `cos` and `atan2`, which floating point does not round alike
on every platform. The wander's generator is its own stream, seeded by
its `seed`, never by `package.json`'s `seed`, as `ext-game`'s ticked
rule sets seed theirs.

An `idle` turn and a `proximity` dialogue read the visitor's position.
In semantic replay that position is the log's `input` entries, sampled
at 10 Hz ([the session log](../session.md), "Replay and determinism");
a turn between two samples is a reader's to draw.

## Conformance

The extension's conformance is the pose of a character at stated times
and the node a dialogue reaches after stated choices: a world
`conformance/npc.json` with characters of each walk, and
`conformance/outcomes/npc.json` with the core motion assertion kinds,
`posed` and `posed_origin` at `time_s`
([`conformance/README.md`](../../conformance/README.md)), carrying a
`visitor` position where an `idle` turn is checked, and a `dialogue`
assertion kind of its own — a list of choices and the node it reaches. A
renderer without the extension draws the bodies (its conformance,
through the core render check). These files arrive with the first
reference implementation, when the extension becomes experimental.

## Reference implementations

None yet. The five references admit the name in strict mode and carry
the block through the fold untouched; none evaluates a walk or runs a
dialogue.

## What is not here

- **Paths around obstacles.** A patrol walks straight legs and a wander
  straight lines to its targets, through whatever is in the way. Path
  finding, avoidance and a navigation mesh want a producer first.
- **A character's look.** Animation clips, a rig, a walk cycle, a
  nameplate's style: the body is the core's and the mesh's, and how a
  walking character is animated is the reader's. Avatars SHOULD use VRM
  ([profiles](../profiles.md), "Extensions").
- **Dialogue that does things.** A choice that sets state, needs an
  item, gives one or runs an action; a condition on a node; text in
  more than one language; voice. Each with the producer that needs it;
  the core's triggers and host actions remain for effects today.
- **Remembered conversations.** Every conversation starts over; the
  `npc.` state namespace is reserved for a version that stores where
  one had got to.
- **Characters that follow the visitor**, flee or fight: a walk whose
  position reads the visitor is not a function of `t`, as patrol and
  wander are (idle only turns), and wants an RFC of its own.
