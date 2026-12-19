# The crowd extension (`ext-crowd`), version 0.1

**Status: experimental.** This page states the shape;
[`schema/extensions/ext-crowd.schema.json`](../../schema/extensions/ext-crowd.schema.json)
pins the fields. The JS reference package computes where a crowd's
members stand (`crowdAt`), and the `crowd_member` cases of its RFC pin
them ("Conformance"); its viewer still draws the crowd entity's body
once, as a reader without the extension does. The
extension leaves experimental when two implementers sign off and a
producer ships a package using it ([CONTRIBUTING](../../CONTRIBUTING.md),
[the registry](registry.json)). The RFC is
[`rfcs/character-records.md`](../rfcs/character-records.md).

This page states the RFC's decisions on crowds (decisions 19 to 22, with
1, 2, 3 and 23 where they reach the crowd), taken on 2026-12-11, and
what follows from them; the RFC keeps the alternatives that were turned
down, with their costs, as the record.

Twelve round a campfire, ten queuing at a stall, sixty in the temple
grounds: the people who are not characters. Nobody wants sixty entities
with sixty names for a crowd; you want one record with a head count and
an activity, and every reader to place the figures in the same spots.
This extension is that record: a block on an entity of its own, holding
a head count, an activity, and an area or a route the members fill.

Everything the extension adds rides under the `ext-crowd` key on an
entity, so the core rule — ignore what you do not understand and never
reject a package for it — makes a crowd harmless to any conforming
reader. A reader that claims the extension draws `count` copies of the
entity's body at the members' poses, instead of the body at the entity's
origin; a reader that does not draws the body once, at the origin — one
stand-in for the crowd; a reader that draws nothing (a headless fold, a
reader of text) reports the head count and the activity (decision 19).

**No model runs anywhere.** A record is data; where each member stands
is a pure function of the record and the time, the same in every reader
and on replay. The only random source is PCG32 as
[`ext-npc`](npc.md) pins it, seeded from the block's own `seed`.

**Terms.** A reader *claims* the extension when it implements this
page's evaluation and says so, as a reference does in the registry's
`implementations`; an *implementing authority* is an authoring
authority that claims it. `t` is the seconds of folded time since load,
the same `t` the core behaviors and `ext-npc`'s walks use ([the world
document](../world.md), "Behavior and triggers"). A *yaw* is a turn
about the parent's +Y, in degrees, that points local +Z along `[sin
yaw, 0, cos yaw]` — `ext-npc`'s facing rule, `atan2(dx, dz)` for a
direction `d`. Yaws compare on the circle: 179.6° and −180.4° are one
facing.

## What it adds

### The block, on an entity of its own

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

The entity's transform places the crowd, its body is the figure each
member is drawn with, and its members are not entities: no ids, no
names, no ops per member, not addressable by any reference (decision
19).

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

`area`:

| Field | Type | Default | Rule |
|---|---|---|---|
| `radii` | `[rx, rz]`, two finite numbers in metres, each ≥ 0 | — (required) | the ellipse's radii along the entity's X and Z |

`route`:

| Field | Type | Default | Rule |
|---|---|---|---|
| `points` | list of `[x, y, z]` | `[]` | the polyline, in the crowd entity's frame |
| `closed` | boolean | `false` | whether the route runs from the last point back to the first |
| `width` | metres ≥ 0 | `0` | how far across the route the members spread |
| `speed` | metres a second | `0` | how fast the members flow along the route; 0 stands, negative runs the route backwards |

The `activity` is plain text in one language, as `ext-about` and
`ext-npc`'s dialogue decided; a length limit is an authority's policy,
reported as a warning (decision 23). How an activity looks is the
reader's.

The bound on `count` is 1..4096: a crowd's cost is linear in its count,
and [security](../security.md) asks loaders to defend against resource
exhaustion. A reader clamps a larger count to the bound; an
implementing authority refuses it (decision 22).

The block is document state: it reaches `manifest.json` and the log
like any entity field, and `ModifyEntity` with the key in its patch
replaces the block whole, as `ext-npc` and `ext-about` do (decision 3).
`ext-crowd` holds no reference: its schema marks no field
`x-entity-ref`, and `schema/entity-refs.json` has no path rooted at
`ext-crowd`.

### The body

A member is drawn with the crowd entity's `shape` or `mesh_asset` (with
its node overrides) and its `material` — the body a reader without the
extension draws once at the origin. Nothing else is copied: the
entity's children are drawn once, posed under the entity as children
always are; its light, audio, behaviors, triggers, modulations and any
`ext-physics` body belong to the entity alone. Members have no
collider, fire no trigger, and have no id; a reader MAY let a click on a
member select the crowd entity. The entity's own behaviors pose the
entity, and the members ride it.

## Where the members stand

### The draws

Start PCG32, as [`ext-npc`](npc.md) pins it ("Wander"), from `seed`.
Draw `count + 1` numbers, each `next() / 2³²`, in this order: `u₀`
first, then `u₁ … u_count`, one per member, member `i` taking `u_{i+1}`
(so member 0 takes the second draw). The number of draws is the same for
every kind and facing, so switching `facing` or `area` for `route`
reorders nothing.

### Member `i`'s pose

Member `i`'s pose is a local transform under the crowd entity — position
`p_i`, a yaw `ψ_i`, scale 1 — composed with the entity's posed transform
as a child's would be.

**Area.** Members stand on Vogel's sunflower spiral in the ellipse
(decision 20): `ρ_i = √((i + 0.5) / count)`, `θ_i = i × γ + 2π × u₀`
with `γ = π(3 − √5)` radians, the golden angle; `p_i = [rx × ρ_i × sin
θ_i, 0, rz × ρ_i × cos θ_i]` — `rx` multiplies the X component, `rz`
the Z, the sine on X as `ext-npc`'s wander writes its targets. The one
draw `u₀` turns the whole pattern, so two crowds of one size differ.

- `facing` `random`: `ψ_i = 360° × u_{i+1}`, in [0, 360);
- `inward`: the yaw of `−p_i`;
- `outward`: the yaw of `p_i`;
- a member with no horizontal offset (1e-12 m or less, its length
  `√(x² + z²)` measured as the core measures a length, the sentence of
  the world document that "Route" below quotes) faces as `random`.

The spiral spreads members evenly over the area with no overlap test and
no loop, in closed form. It promises no gap: the spacing shrinks as the
count grows, and 4096 members in a circle of radius 4 m stand closer
than a body's width. Twelve in a circle of radius 4 m stand at least
1.785207 m apart; the campfire crowd's twelve, in its ellipse of radii 4
and 2 m, at least 1.007366 m.

**Route.** The segments are `P₀ → P₁ … Pₘ₋₂ → Pₘ₋₁`, and for a closed
route also `Pₘ₋₁ → P₀`; `L` is the sum of their lengths in three
dimensions, so a vertical segment has a length. A segment's length, and
its horizontal length below, are the core's length ([the world
document](../world.md), on behaviors with non-finite fields): "A length
is `√(x² + y² + z²)` computed in double precision, so a vector whose
squares overflow, such as `[1e200, 0, 0]`, has an infinite length."
Member `i`'s arc length
is `s_i = L × (i + u₀) / count + speed × t`, folded into `[0, L)` by `s
− L × floor(s / L)`, a finite result that rounding leaves outside
`[0, L)` taken as 0: an open route's member that passes the last point
reappears at the first, and a closed route's comes round. The member
stands on the first segment `A → B` whose cumulative end exceeds `s_i`,
the last if none does. With `start` the sum of the lengths before that
segment and `ℓ` its own length, the member is at the fraction `f = (s_i
− start) / ℓ` of it (0 on a segment of no length), at the point `A + f
× (B − A)`, computed in that order, before the offset below.

The segment's yaw `ψ_seg` is the yaw of its direction; on a segment with
no horizontal direction (a horizontal length of 1e-12 m or less), the
nearest earlier segment's that has one — counting back round the route
on a closed one, as a patrol's loop does, and back to the first segment
only on an open one — and with none, 0. The member's yaw is `ψ_seg`,
plus 180° when `speed` is negative. Its position is offset across the
route by `(u_{i+1} − 0.5) × width` along `[cos ψ_seg, 0, −sin ψ_seg]`,
using `ψ_seg` before the 180°; the offset jumps at a corner, which is
look.

With fewer than two points, or `L` of 1e-9 or less or overflowing,
every member stands at the first point (or the origin, with none) with
yaw 0 and no offset, at every `t`: such a route does not read `t`, as
`path_follow` holds its entity on its first waypoint for "a path of no
length (`L` at or under 1e-9, or overflowing)" ([the world
document](../world.md), `path_follow`) and the patrol holds its
character on `P₀` for "a path of no length (the legs' lengths sum to
1e-9 or less, or overflow)" ([`ext-npc`](npc.md), "When it does nothing
or holds").

An area crowd stands; a route crowd stands at `speed` 0 or flows along
the route at `speed` metres a second, each member's place a function of
`t` (decision 21).

### The ground

`follows_ground` and `ground_offset` are `ext-npc`'s ([`ext-npc`](npc.md),
"The ground"), applied per member.

### A change of `count`

A change of `count` moves every area member, since `ρ_i` depends on
`count`, and every route member, since `s_i` does; each member keeps its
own draw, so its facing (`random`) and its offset across a route stay.
That is accepted under decision 20: a member has no identity to keep,
so a head-count edit that reflows the crowd costs nothing a reader can
lose.

### Worked examples

These are in the crowd entity's frame; the entity's transform carries
them into the world.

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

## Intake

An implementing authority MUST refuse a block holding a key this page
does not name; a missing or out-of-range `count`; a missing `seed`; both
or neither of `area` and `route`; an `area` without `radii` of two
finite numbers; `facing` on a route or a value it does not list; a
radius or a width below 0; a non-finite number. It MUST also refuse a
batch that leaves `ext-crowd` and `ext-npc` on one entity, whichever of
the two the batch changed: a crowd is not a character. Each refusal
carries a JSON pointer and refuses the whole batch.

An authority that does not implement the extension admits the
registered name and carries the block unchanged
([profiles](../profiles.md), "Extensions"), as the five references do
today.

## Values a reader cannot read

A reader skips the smallest part that holds what it cannot read, carries
the whole block unchanged, and never fails the package. The rows apply
in table order.

| What it meets | What it does |
|---|---|
| `ext-crowd` that is not an object | carries it; the entity is drawn as without the extension |
| an unknown key | carries it and ignores it |
| a field of the block, of `area` or of `route` whose value is `null` | reads it as absent, as `ext-npc` and the core read it; an element of a list is not a field, so a point that is `null` or holds `null` is a point of the wrong type |
| a crowd with no readable `count` (absent, 0, negative or not an integer), both or neither of `area` and `route`, an `area` without `radii` of two finite numbers, or a non-finite number as the value of a field this page names or as an element of `radii` or of a point | no crowd: the entity is drawn as a plain entity |
| a `route` that is not an object; a route field of the wrong type — a `points` that is not a list of `[x, y, z]`, each three numbers, a `closed` that is not a boolean, or a `width` or a `speed` that is not a number | no crowd, as `ext-npc` treats a walk field of the wrong type; an absent field is its default, and `points` absent or `[]` is a route of fewer than two points ("Route") |
| on a route that reads `t` (two points or more, `L` above 1e-9 and finite), a member's arc length (before or after the fold) or position that does not come out as a finite number, the formulas of "Route" evaluated as written in double precision — coordinates and a width, a speed or a time too large | no crowd at that time |
| a `count` above 4096 | clamps it to 4096 |
| a `seed` that is not an integer in 0..2⁵³−1 | no crowd, as `ext-npc` treats its seed |
| a `facing` on a route | ignores it; a route faces along itself |
| a `facing` on an area that it does not list | reads it as `random` |
| `ext-crowd` and `ext-npc` on one entity | poses the entity by its walk, and the members ride it |
| an `activity`, a `follows_ground` or a `ground_offset` of the wrong type | reads it as absent: no activity, `false`, 0 |
| a radius or a width below 0 | reads it as 0 |

The rows on `null`, on a route of the wrong type, and on an
`activity`, a `follows_ground` or a `ground_offset` of the wrong type
are this page's, written from how `ext-npc` and the core read such
values. The row on an arc length or a position that does not come out
finite, and the fold's rounding clause under "Route", are this page's
own: neither `ext-npc` nor the core says what a time that is not
finite, or a `speed × t` that overflows, gives.

## Time, replay and strict determinism

A crowd is a function of its seed and `t`. The generator's draws are
integers and identical on every reader; positions and facings are
computed in double precision and compared within the conformance
tolerances, as the motion behaviors' are. This page promises no
bit-exact pose, under
[`ext-strict-determinism`](strict-determinism.md) or otherwise. A
crowd's generator is its own stream, seeded by its `seed`, which the
strict-determinism page's generator clause exempts for extension-seeded
streams.

## The round trip

What a producer's save cannot carry: members placed its own way. A
producer whose runtime places members its own way cannot write those
places; on load the crowd reflows by the spiral or the route. A producer
that adopts this page's placement loses nothing.

## Conformance

The extension's conformance is where the members stand at stated
times: the world [`conformance/crowd.json`](../../conformance/crowd.json)
and its outcomes,
[`conformance/outcomes/crowd.json`](../../conformance/outcomes/crowd.json),
defined in [`conformance/README.md`](../../conformance/README.md):

- **A `crowd_member` assertion kind**: at `time_s`, member `i`'s
  position and yaw in the crowd entity's frame, and through
  `posed_origin` its world origin, with the `posed` tolerances (1e-4 m,
  1e-3°, yaws compared on the circle); the draws themselves exactly.
- **A generator**, `conformance/outcomes/generate-crowd.mjs`, writing
  the world and the outcome file from an evaluator written from the
  formulas, as `outcomes/generate-motion.mjs` does for the motion
  behaviors, and **a runner** in each claiming reference.
- **Cases**: the worked examples above; a crowd of one; an inward and an
  outward crowd; a closed route; a negative speed; a route of one point;
  a `count` change.

**What cannot be pinned:** how an activity looks; the members' bodies
and their animation; the height of anything under `follows_ground`,
which `ext-npc` already leaves to each reader's surface; whether a
reader of text draws anything. **A rule for the cases:** none sits
exactly on a segment's end, where an evaluation in float32 and one in
double can fall on different sides; a case asserts either side. The
generator enforces it, with the wider guards that
[`conformance/README.md`](../../conformance/README.md) lists under
`outcomes/crowd.json`.

## Reference implementations

The JS package's `openworldformat/crowd` evaluates the block: `crowdAt`
gives the draws and each member's position and yaw in the crowd
entity's frame at a time `t`, and its world origin when handed the
entity's posed transform, and passes the conformance outcomes
(`js/test/crowd-outcomes.test.mjs`). The five references admit the
name in strict mode and carry the block through the fold untouched;
none reads the block strictly.

## What is not here

- **Anything that needs a model**, and **events drawn at random.** The
  record is all a reader reads, and nothing happens that the record does
  not hold.
- **Pathfinding.** A route is the polyline written; nothing goes round
  obstacles, as `ext-npc` already leaves out.
- **Animation clips and speech.** How queuing looks, a walk cycle, a
  voice: the reader's, as `ext-npc` leaves its look.
- **Crowds with schedules, crowds that mill about, members as
  individuals**, an area filling a street grid, avoidance between
  figures. A milling crowd is a later version (decision 21).
