# RFC: Motion behaviors in closed form — orbit, look_at, path_follow and bounce

**Status:** proposed (2026-12-03). The baseline is what the format's
JS reference renderer and the Swift package drew when this draft was
written, with the schema's field descriptions winning where they speak;
"The problem" and "The alternatives (decisions)" describe the renderers
as they drew then, before the changes under "What each implementation
changes". The proposed
normative text is in [the world document](../world.md) ("The motion
behaviors"); [`conformance/outcomes/behaviors.json`](../../conformance/outcomes/behaviors.json)
and [`conformance/outcomes/motion.json`](../../conformance/outcomes/motion.json)
pin it with poses at stated times, and
[`conformance/outcomes/cinematography-motion.json`](../../conformance/outcomes/cinematography-motion.json)
pins the cameras' −Z, which it proposes for ext-cinematography 0.5.
Of the fourteen points under "The alternatives (decisions)", decision 1
was decided with the draft; the maintainer decided the other thirteen
on 2026-12-03, each as recommended. The alternatives and their costs
stay below as the record, and the text and the numbers follow the
decisions. The status
stays "proposed" until the two implementers sign off, as stated under
"Landing condition".

## The problem

[The world document](../world.md) promises that every behavior is "a
function of folded time, evaluated from the entity's authored
transform", so a seek lands where the clock says and two renderers
agree. It then gives formulas for `spin`, `swing` and `pulse`, says
`bob` and `orbit` move "as their fields say", and names `look_at`,
`path_follow` and `bounce` with nothing more. Nothing in `spec/` says
whether a behavior's numbers are parent-local or world space, which
local axis faces a target, where an orbit starts, what `tilt` does, what
`once` does, how a bounce runs over time, or which behaviors replace a
part of the pose and which add to it.

Three renderers fill the gap three ways:

- **The JS reference renderer** (`js/src/render.js`, `makeBehavior`;
  what the website and the public gallery draw with) evaluated `orbit`
  and `look_at` per frame from time, but stepped `path_follow` and
  `bounce` by frame time, so they could not be seeked and drifted with
  the frame rate. Its `ping_pong` never reversed, its `once` never
  stopped, its bounce defaults were not the schema's, and its `look_at`
  read the target wherever the frame loop happened to have left it.
- **The Swift package** (`swift/Sources/OpenWorldFormat/Behaviors.swift`;
  what worldwalk draws on Apple) followed the JS renderer in closed
  form, and let the schema win where JS read a field otherwise.
- **The Bevy renderer** of the LocalGPT apps computes `path_follow` and
  `bounce` from time alone and reads the schema's defaults and damping
  as Swift does, but differs from both JS and Swift in seventeen
  places, each listed under "The alternatives (decisions)": where an
  orbit starts, what `tilt` does, where a moving centre is read, which
  centre wins when both are set, which local axis faces a target, the
  frame a look-at reads, the frame and up an oriented path builds its
  facing in, whether a `loop` walks or jumps back, where a bounce starts and
  whether it settles, a path of no length, a negative path speed, the
  facing on a ping-pong's return, a target on top of its entity, a
  look straight up or down, a damping above 1, a gravity of 0 or less,
  and the precision it evaluates in.

No conformance case pinned a number for any of the four. The
`conformance/behaviors.json` bouncer's first rebound peaks about
1.445 m above its surface in the JS renderer and 1.70 m in Swift; the
tolerance is 1 mm.

The cinematography extension already leaned on the missing split:
"an absolute behavior such as `PathFollow` MAY overwrite keyed
translation" ([ext-cinematography](../extensions/cinematography.md),
"Exact track evaluation", step 4, which this draft brings into line
with the core rule).

## The proposal

Every behavior is a pure function of folded time `t`, in closed form.
The forms are the Swift package's, with the thresholds it uses stated;
the points where the text departs from Swift are listed under "What
each implementation changes". The rules shared by all four, then each
one.

### Shared rules

- **Time.** `t` is seconds of folded time since load. A pose at `t`
  depends on `t` and the document alone: not on the frames drawn
  before it, nor on the order entities are listed in, nor on the order
  a renderer evaluates them in.
- **Precision.** A renderer SHOULD evaluate in double precision. The
  outcomes are computed in double precision and carry a tolerance a
  float32 pipeline meets (below). The defaults are the decimal values
  the schema's reference types state (9.8, 0.7); the schema prints them
  as float32 values only because of the type it records them in.
- **Space.** A behavior's numbers — waypoints, `center_point`,
  `surface_y`, the orbit's axis — are in the entity's **parent frame**,
  the frame its `transform` is written in. (The axes of `spin` and
  `swing` are local, as the schema says.) A length is `√(x² + y² + z²)`
  in double precision, so a vector whose squares overflow, such as
  `[1e200, 0, 0]`, has an infinite length. World space is read in two
  places: `look_at` composes the eye and the target through their posed
  parents, and both `look_at` and `orient_to_path` build their facing
  against world +Y and carry it back into the parent frame.
- **Replace and compose.** Behaviors apply in array order, each to the
  pose the ones before it left. `orbit` and `path_follow` **replace**
  the position; `path_follow` with `orient_to_path` also replaces the
  rotation; `bounce` replaces the **Y** of the position only;
  `look_at` replaces the rotation. `spin`, `swing`, `pulse` and `bob`
  **compose** onto what they are given: `spin` and `swing`
  post-multiply the rotation by a turn about their local axis, `pulse`
  multiplies the scale, and `bob` adds
  `amplitude × sin(2π × frequency × t + radians(phase))` along its
  unit axis to the position, in the parent frame; an axis of length
  1e-12 or less, or overflowing, bobs along +Y. So `[look_at, spin]`
  rolls an aimed entity, `[spin, look_at]` discards the spin,
  `[path_follow, bounce]` bounces along a path, and
  `[bounce, path_follow]` loses the bounce.
- **References.** `center` and `target` resolve by id (a name in a
  document not yet ingested resolves by name). A reference that does
  not resolve is a missing one.
- **Non-finite numbers.** JSON cannot write one, but a reader may parse
  an out-of-range literal (`1e400`) as infinity. A behavior with a
  non-finite field SHOULD NOT run: the pose stays as the behaviors
  before it left it. That rule comes first; the fallbacks below — an
  axis of no length, a path of no length — apply to finite fields whose
  derived length is zero, at or under its threshold, or overflows.

### `orbit`

**Fields** (schema defaults): `center` (none), `center_point` (none),
`radius` 5, `speed` 36 degrees a second, `axis` `[0, 1, 0]`, `phase` 0
degrees, `tilt` 0 degrees.

**Space.** Parent frame.

**Closed form.** The centre `c` is, when `center` is set, the `center`
entity's **authored** position — its `transform.position` as written —
or the origin when `center` does not resolve; when `center` is absent,
`center_point`; else the origin (decisions 3 and 5). The axis is
`a = axis / |axis|`, or `[0, 1, 0]` when `|axis|` is 1e-12 or less or
not finite. The basis:

```
up      = [0, 1, 0]  if |a.y| < 0.99,  else [1, 0, 0]
right   = normalize(up × a)
forward = a × right                      (unit: a ⟂ right)
θ       = radians(speed × t + phase)
p(t)    = c + radius × (right × cos θ + forward × sin θ)
```

`right` is where the circle starts and `forward` a quarter turn on:
the motion is a right-handed turn of `right` about `a`, so a positive
speed runs counter-clockwise seen from the tip of the axis. About the
default +Y axis, `up` is +X, `right` is +Z and `forward` +X: the
orbit starts on +Z of the centre and turns toward +X. About +X it
starts on −Z and turns toward +Y; about +Z it starts on +X and turns
toward +Y; about −Y it starts on −Z and turns toward +X.

The basis is not continuous in the axis: where `|a.y|` crosses 0.99,
an axis about 8.1° off ±Y, `up` switches from +Y to +X and the start
point jumps by a quarter turn (and so does the line a tilted plane tips
about). The Bevy renderer's basis jumps
elsewhere, where `axis.z` changes sign (decision 4).

`tilt` tips the plane of the circle, keeping its radius (decision 2):

```
right_tilt = right × cos(radians(tilt)) + a × sin(radians(tilt))
p(t)       = c + radius × (right_tilt × cos θ + forward × sin θ)
```

A tilt of 0 is the circle above.

**At t = 0** the entity is at `c + radius × (right_tilt ×
cos(radians(phase)) + forward × sin(radians(phase)))`, wherever it was
authored.

**Replaces** the position. Rotation and scale are untouched; an orbit
does not turn to face its travel.

**Degenerate cases.**

| Case | Result |
|---|---|
| `radius` 0 | On the centre. |
| `radius` negative | The formula as written: the opposite point of the circle. |
| `speed` 0 | Still, at the phase's point. |
| `speed` negative | The same circle, run the other way. |
| `axis` of length 1e-12 or less, or overflowing | `[0, 1, 0]` (before this RFC's changes the JS renderer left the entity on the centre). |
| `center` set but missing (deleted, never bound) | The origin (decision 5). |
| `center` and `center_point` both set | `center` wins; `center_point` is not used. A writer MUST NOT set both (the schema calls them mutually exclusive); a reader accepts it. |
| `center` that moves (has behaviors, a track, or a moving parent) | Its authored position still: the centre does not follow (decision 3). |
| `center` under a different parent | Its authored `position` numbers, read in the orbiter's parent frame. Author an orbit about an entity that shares its parent. |

### `look_at`

**Fields:** `target`, required, an entity reference.

**Space.** World, carried back to the parent frame.

**Closed form.** The eye `e` is the entity's origin in world space
from the pose the behaviors before it left, through its posed parents.
The aim `g` is the target's origin in world space at the same `t`,
**located with every `look_at` left out**: the target and its whole
ancestor chain are posed as if no entity had a `look_at`, with all
their other behaviors (and tracks), so an `orient_to_path` among them
reads its parents without their `look_at`s too. A `look_at` turns its own entity and never moves
that entity's origin, so this changes `g` only when an ancestor of the
target has a `look_at`; in exchange no reference can loop back, and the
pose cannot depend on evaluation order (decision 7). With `d = g − e`,
`look_at` sets the rotation, relative to the parent, to

```
R_local = R_parent⁻¹ × L(d)
```

where `R_parent` is the parents' posed world rotation (their own
`look_at`s included) and `L(d)` is the rotation whose columns are

```
z = d / |d|          (z = [0, 0, 1] when d is zero)
x = normalize([0, 1, 0] × z)
y = z × x
```

— local **+Z** toward the target, local +Y as near world +Y as it can
be. When the unit `z` is parallel or antiparallel to +Y, 0.0001 is
added to its Z component and it is renormalized before `x` is built, so
straight up and straight down are defined (the rule three.js uses).

**At t = 0** it faces the target's pose at t = 0. Nothing else depends
on time.

**Replaces** the rotation. Position and scale are untouched.

**Degenerate cases.**

| Case | Result |
|---|---|
| `target` missing | The behavior does nothing: the rotation stays as the behaviors before it left it ([the session log](../session.md): it looks at nothing until it is retargeted or dropped). |
| Target on top of the entity (`d` zero) | `z = [0, 0, 1]`: the entity faces world +Z, level (decision 12). |
| `d` parallel or antiparallel to world up | The nudge above (decision 12). |
| Target listed before or after the entity | The same pose. |
| The entity is its own target, or the targets form a cycle | No cycle arises: every target is located with `look_at` left out. An entity aiming at itself aims from its pose before the `look_at` to its position with every `look_at` left out: `d` is zero unless a behavior after the `look_at` moves it, or an ancestor's `look_at` turns the frame it hangs in. |

**Cameras.** The camera of
[`ext-cinematography`](../extensions/cinematography.md) looks down its
entity's local **−Z** when it has no aim, so under this rule a camera
entity with a `look_at`, or on a path with `orient_to_path`, turns its
back to where it should look. The core text says +Z for every entity;
the extension, at version 0.5 as this RFC proposes, adds that a camera
entity takes the rotation built the same way from the reversed
direction, `−d` (or `−D`), the coincident case and the vertical nudge
included, so it turns its −Z for `look_at` and `orient_to_path` alike
(decision 6).

**Lights.** The format does not define how a light's `direction`
relates to its entity's rotation: the schema says only "Direction
vector for directional/spot lights", and the spec never mentions it.
The JS renderer aims a three.js light at a target object it places
once, at the entity's authored position plus `direction`, in the
scene; so a light-only entity, whose object is the light, keeps its
beam when turned, while on an entity with a shape or a mesh the light
hangs a metre above the entity's origin (three.js's default light
position) and its beam swings when the entity turns, and on any entity
the beam drifts when the entity moves. That relation is undefined today
and is left to a separate question about lights. A `look_at` turns the
entity, as it turns any entity; what that does to a beam follows
whatever the lights question decides.

### `path_follow`

**Fields:** `waypoints`, required, points in the parent frame;
`speed` 2 metres a second; `mode` `loop` (or `ping_pong`, `once`);
`orient_to_path` false.

**Space.** Parent frame. The waypoints are absolute positions, not
offsets from the authored one.

**Closed form.** With `n` waypoints `w₀ … wₙ₋₁`, the path is the
segments `wᵢ → wᵢ₊₁` — and, for `loop`, the closing segment
`wₙ₋₁ → w₀`. `Lᵢ` are their lengths and `L` their sum; a path with
`L` at or under 1e-9, or overflowing, has no length. With
`s = speed × t`, the distance `u` along the path from `w₀`, and the
direction of travel `σ`:

| Mode | `u` | `σ` |
|---|---|---|
| `loop` | `s mod L` (the remainder in `[0, L)`) | `sign(speed)` |
| `ping_pong` | `v = s mod 2L` (in `[0, 2L)`); `u = v` if `v ≤ L`, else `2L − v` | `sign(speed)` while `v ≤ L`, else `−sign(speed)` |
| `once` | `clamp(s, 0, L)` | `sign(speed)` |

(`sign(0)` is +1.) The entity stands on segment `i`, the **first
segment whose cumulative end `L₀ + … + Lᵢ` is at least `u`** (the last
segment if none is), at fraction `f = (u − L₀ − … − Lᵢ₋₁) / Lᵢ`, at
most 1, and 0 on a segment of no length; its position is
`wᵢ + f × (wᵢ₊₁ − wᵢ)`. Distance runs at constant speed along the
polyline. (The Swift package walks the segments by subtracting each
length from `u`, which can pick the neighbouring segment by one unit
in the last place at an exact corner; no outcome sits there with a
facing.)

With `orient_to_path`, the rotation becomes `R_parent⁻¹ × L(D)`, with
`L` as for `look_at` and `D` the chosen segment's direction
`σ × (wᵢ₊₁ − wᵢ) / Lᵢ` carried into the world by the parents' posed
rotation. Between corners, local +Z points the way the entity is
going — on the way back of a `ping_pong` too, and at a negative speed.
At the instants the rule above lands exactly on a corner, the facing is
the chosen segment's, which is not always the way the entity is about
to go: at t = 0 at a negative speed, a `loop` faces back along its
first segment while it moves onto its closing leg, and a `ping_pong`
faces back along its first segment while it moves forward along it.
The facing snaps at each corner.

**At t = 0** it is on `w₀`, facing the first segment — against it for
a negative speed, as just said.

**Replaces** the position, and the rotation with `orient_to_path`.

**Degenerate cases.**

| Case | Result |
|---|---|
| Fewer than two waypoints | The behavior does nothing. |
| `mode` not `loop`, `ping_pong` or `once` | Read as `loop` by a reader that runs the behavior. |
| No length (`L` ≤ 1e-9, or overflowing) | On `w₀`; the rotation is untouched (decision 11). |
| A segment of no length | Passed through in no time; on it, no rotation change. |
| `speed` 0 | On `w₀`, facing the first segment. |
| `speed` negative | `loop` runs the closed path backwards, `ping_pong` runs its cycle backwards, `once` stays on `w₀` (decision 11). |
| `once` after `L / speed` | On the last waypoint, for good, facing the last segment. |

### `bounce`

**Fields:** `height` 3, `gravity` 9.8 m/s², `damping` 0.7 (the energy
a bounce keeps), `surface_y` 0.

**Space.** The parent frame's Y.

**Closed form.** Dropped from rest at `surface_y + height`, a
sequence of parabolas. With `h = height`, `g = gravity`,
`v₀ = √(2gh)` (the speed at the first impact), `T₀ = v₀ / g` (the
fall), `r = √clamp(damping, 0, 1)` (the speed a rebound keeps) and
`v_min = 0.1` m/s, the cases in order, the first that applies:

```
h ≤ 0:                 y = surface_y
t ≤ 0 or g ≤ 0:        y = surface_y + h
t < T₀:                y = surface_y + h − g t² / 2
v₀ r < v_min:          y = surface_y
```

Otherwise rebound `k` (k = 1, 2, …) leaves the surface at
`vₖ = v₀ rᵏ` and lasts `2vₖ / g`, peaking `h × dampingᵏ` above the
surface. The rebounds that run are `k = 1 … K`, where `K` is the
largest `k` with `vₖ ≥ v_min`; then the cycle relaunches at rebound 1,
so a bounce never settles. With `τ = (t − T₀) mod C`, `C` the cycle
`Σₖ₌₁..K 2vₖ / g`, and rebound `m` the one whose span holds `τ` (`τ'`
the time since it left the surface):

```
y = surface_y + max(0, vₘ τ' − g τ'² / 2)
```

With `damping` at 1 or more, every rebound is `v₀` and the cycle is
`2v₀ / g`, peaking at `h`.

**At t = 0** the entity is at `surface_y + height`, at rest.

**Replaces** the position's Y; X and Z come from the behaviors before
it, or the authored position.

**Degenerate cases** (in the order above, so a height of 0 or less wins
over everything else):

| Case | Result |
|---|---|
| `height` 0 or negative | On `surface_y`, whatever `gravity` and `t` are. |
| `gravity` 0 or negative (with a positive height) | Held at `surface_y + height` (decision 13). |
| `t` negative | `surface_y + height`. |
| `damping` 0 or negative, or a first rebound slower than `v_min` | Dropped once; then on the surface for good. |
| `damping` above 1 | As 1: every bounce to `height` (decision 13). |

## The alternatives (decisions)

The renderers are described as they drew when the draft was written,
before the changes under "What each implementation changes". Decision 1
came decided with the draft; the maintainer decided the other thirteen
on 2026-12-03, JS and Swift against the Bevy renderer where they
differ, each with the recommendation it was offered with. Every
recommendation was taken. The alternatives and
their costs are kept as the record of what was weighed.
Seventeen of the differences are the Bevy renderer's, in decisions 2 to 9
and 11 to 14; decision 10 is one all three renderers share against the
schema's wording.

1. **Closed form, every one** — decided. The JS renderer's stepped
   `path_follow` and `bounce` cannot be seeked and drift with the frame
   rate; Swift and the Bevy renderer already compute both from time.

   **Decided (2026-12-03):** the closed form for all four, as the
   maintainer's baseline for this draft.

2. **The orbit's `tilt`.** Three readings:
   - *The Y shear* (JS and Swift today):
     `r × sin(radians(tilt)) × cos θ` added to the Y of the position, in
     the parent frame. The orbit is no longer a circle of `radius`: for
     an axis along Y its start lies `r√(1 + sin²(tilt))` from the
     centre, and for an axis off Y the lift is along the parent's Y,
     not out of the orbit's plane.
   - *The in-plane skew* (the Bevy renderer): `right` alone turned by
     `tilt` about the axis, inside the plane. The path never leaves the
     plane; it becomes an ellipse with uneven speed, and a tilt of 90
     collapses it to a line.
   - *A true inclination of the orbit plane* — **recommended**. The
     schema's own word is "inclination". The construction:

     ```
     right_tilt = right × cos(radians(tilt)) + a × sin(radians(tilt))
     p(t)       = c + radius × (right_tilt × cos θ + forward × sin θ)
     ```

     This is today's circle turned by `tilt` about the line through the
     centre along `−forward` (right-handed), equivalently by `−tilt`
     about `+forward`: `forward` stays, and the start point tips toward
     `+a`. The orbit's axis becomes
     `a × cos(radians(tilt)) − right × sin(radians(tilt))`. It keeps
     the radius (`right_tilt` and `forward` are orthonormal) and equals
     today's orbit at tilt 0. For an axis along Y its start rises as
     high as the shear's — `r × sin(tilt)` along the axis — and is
     drawn in by `r × (1 − cos(tilt))`, where the shear keeps the
     start's reach and so leaves the circle. The conformance orbiter
     (tilt 15°, radius 3, about +Y from the hub at `[0, 1.5, 0]`) starts
     at `[0, 2.276, 3]`, 3.099 m from the hub, under the shear; at
     `[0, 2.276, 2.898]`, 3 m from it, inclined.
   No reading of tilt leaves every renderer alone; the inclination
   changes Swift and JS (one line of the basis each) and the Bevy
   renderer. It is also the point closest to a change of meaning (see
   "The cost"): JS and Swift draw the shear today, and the inclination
   moves every tilted orbit in them, all eighteen gallery orbiters
   among them. Part of this decision is whether that alone calls for a
   major version; this draft recommends not, since the shear was never
   stated and the Bevy renderer already draws a third shape.

   **Decided (2026-12-03):** the true inclination: the orbit plane tips,
   keeping the radius. No major version for it. The tilted
   `orbiter_entity` and the `watcher` aiming at it join the outcomes.

3. **A moving centre.** Read the centre's **authored** position (JS and
   Swift; recommended, as the baseline), its pose at `t`, or its pose
   one frame ago (the Bevy renderer). The authored read keeps the orbit
   free of any dependence on another entity's evaluation: two entities
   that orbit each other need no rule. `look_at` reads its target posed
   at `t` because an aim at a stale spot shows at once, and it needs the
   cycle rule of decision 7 for that. The cost is real:
   `conformance/motion.json`'s `both_centres` orbits the bobbing pole's
   authored spot while it aims at the pole itself, and the Bevy
   renderer's zen-garden template has three orbits about a canopy that
   bobs, which under the recommendation circle the canopy's authored
   spot rather than the canopy. **The alternative** consistent with
   `look_at` is the centre's posed origin at `t`, located with every
   `orbit` left out (as a look-at target is located with every `look_at`
   left out), so no chain of centres loops back. That follows a centre
   that bobs, walks a path, bounces, rides a track or moves with its
   parent, but not one that itself orbits: a moon about an orbiting
   planet still circles the planet's unorbited spot, so the alternative
   buys the canopy and not the moon. It is a small change in JS and
   Swift. The one-frame-late read is frame-dependent and feeds back when
   two orbits reference each other; it is not a candidate.

   **Decided (2026-12-03):** the centre's authored position: a moving
   centre is orbited at its authored spot.

4. **The orbit's start.** JS and Swift build the basis above; the Bevy
   renderer takes its maths library's orthonormal pair, starting on its
   `T` and turning toward its `B`. Axis by axis: about +X and +Z the
   two agree; about +Y, JS and Swift start on +Z and the Bevy renderer
   on +X, a quarter turn ahead; about −Y, on −Z and on +X, again a
   quarter turn ahead; about the oblique `[1, 1, 0]` of
   `conformance/motion.json`, 45° apart. The Bevy basis is
   discontinuous where `axis.z` changes sign, the JS and Swift one where
   `|a.y|` crosses 0.99. Evidence for +Z (JS and Swift): two shipping
   renderers, the website and the public gallery draw it, and it is a
   construction stated in full. Evidence for +X (the Bevy renderer):
   the conformance world's own tilted orbiter is authored exactly at
   +X of its hub, at its radius — Bevy's untilted start — and the
   eighteen orbiters of the two gallery worlds that have orbits were
   authored in the LocalGPT apps and saved on Bevy's orbit path. The
   gallery, drawing +Z, already draws each of them a quarter turn from
   where it was saved. **Recommended: +Z**, at the cost that every
   orbiter authored in the LocalGPT apps moves a quarter turn from its
   saved spot about a Y axis when Bevy follows; the alternative moves
   every orbit in JS, Swift, the website and the gallery instead.

   **Decided (2026-12-03):** the JS and Swift basis: phase 0 at +Z of
   the centre about a Y axis.

5. **`center` beside `center_point`.** The schema speaks:
   `center_point` is the "Fixed point to orbit around `[x,y,z]` (used
   if `center` is None)", and `center` is "mutually exclusive with
   `center_point`". Read literally, once `center` is set `center_point`
   is not used, whether or not `center` resolves; the schema does not
   say where an unresolved centre is, and the origin is every
   renderer's answer when there is nothing else. That is the Bevy
   renderer's reading. JS and Swift fall back to `center_point` when
   `center` does not resolve. **Recommended: the schema's reading** —
   `center` while it is set (the origin when it does not resolve),
   `center_point` only without `center`. It changes one line in JS and
   in Swift, and no outcome, since no conformance world carries a
   dangling reference. In both readings a writer MUST NOT set both.

   **Decided (2026-12-03):** the schema's reading: `center` while it is
   set, the origin when it does not resolve, and `center_point` only
   without `center`.

6. **The facing axis, and cameras.** Local +Z toward the target and
   along the path (JS and Swift; recommended: the side a glTF asset
   fronts, and what two shipping renderers and the gallery draw), or
   local −Z (the Bevy renderer, Bevy's own `look_at`). The core text
   says +Z for every entity, for both `look_at` and `orient_to_path`.
   For cameras, CONTRIBUTING's must-ignore rule keeps core semantics
   out of an extension's keys, and the extension says "a camera is
   animated exactly like any other entity"; but its camera looks down
   −Z, so a camera with a `look_at` or on a dolly path with
   `orient_to_path` looks backwards. **Recommended:** keep the core at
   +Z, and if the maintainer wants cameras to face their target and
   their path, say so in a sentence in
   [`spec/extensions/cinematography.md`](../extensions/cinematography.md):
   for an entity carrying a camera, `look_at` and `orient_to_path` turn
   local −Z where the core turns +Z. (An `aim_entity` already aims a
   camera at an entity and wins over its rotation; nothing aims a
   camera along its path.)

   **Decided (2026-12-03):** local +Z for every entity in the core, for
   `look_at` and `orient_to_path`, and one sentence in the
   cinematography extension turning a camera entity's −Z instead.
   `slate_cam` and `dolly_cam` pin the camera case.

7. **The frames `look_at` and `orient_to_path` read, and cycles** (two
   Bevy differences). World origins through posed parents, carried back
   to the parent frame (JS and Swift; recommended), or the parent-local
   translations of both entities (the Bevy renderer: wrong for a target
   under another parent, and a frame late for a target that moves). The
   target is located with every `look_at` left out (recommended), so no
   cycle can arise and the result cannot depend on evaluation order; the
   cost is that an aim at a child of an aiming mount — a camera aiming
   at a barrel whose turret aims at the player — reads the mount
   unturned. The order-free alternative leaves `look_at` out only for
   entities whose references form a cycle, which keeps the turret case
   but needs every renderer to find cycles. Swift today counts an
   ancestor's aim and reads the entity already being posed at its
   authored pose, which depends on which member of a cycle is posed
   first. Pinned by `spotter`, which aims at a barrel on a turret that
   aims at a moving player, and by `lead` and `follower`, which aim at
   each other. `orient_to_path` builds its facing the same way: against
   world +Y, from the segment's direction carried into the world through
   the parents' posed rotation, nudged as a look-at is when a segment is
   vertical (JS and Swift; recommended, so an oriented path and a
   look-at agree on what is level). The Bevy renderer turns the local
   transform with the parent-local direction and its parent's +Y, which
   rolls about the path under a parent that pitches or rolls, and takes
   its maths library's fixed roll on a vertical segment. Neither is
   pinned yet: no oriented path in the outcomes has a turned parent or a
   vertical segment.

   **Decided (2026-12-03):** world origins through the posed parents, a
   target located with every `look_at` left out, and `orient_to_path`
   built against world +Y through the parents, nudged when a segment is
   vertical.

8. **The `loop`'s closing leg.** The schema says "\"loop\" wraps back
   to start", which reads as naturally as a jump back to the first
   waypoint as a walk to it: it does not settle this. Walk back from
   the last waypoint to the first (JS and Swift; recommended: two
   shipping renderers and the gallery draw it, and the Bevy renderer's
   own timeline already assumes it), or jump (the Bevy renderer's
   evaluator). Only the jump can express both behaviours: under it,
   repeating the first waypoint at the end makes the walk back, while
   under the walk, repeating it adds a closing leg of no length and the
   entity still walks from the second-to-last waypoint to the first.
   The walk's cost: no loop can ever jump, and content drawn in the
   Bevy renderer as an open loop — the LocalGPT apps' patrol templates,
   and the 8 m closing side of `conformance/behaviors.json`'s
   `path_loop` — walks a side the Bevy renderer never drew.

   **Decided (2026-12-03):** walk the closing leg back to the first
   waypoint.

9. **The bounce's start and end.** Dropped from rest at
   `surface_y + height`, relaunching at the first rebound for ever
   (JS and Swift; recommended: the conformance bouncer is authored at
   the top, and the Bevy renderer's timeline and its own templates
   assume a repeating bounce), or launched from the surface and
   settling for good (the Bevy renderer's evaluator, after about 9.6 s
   with the defaults). Settling is a one-shot, which reads badly for a
   behavior that "runs from load" and for a world opened at a late `t`.

   **Decided (2026-12-03):** dropped from rest at the top, bouncing for
   ever.

10. **`orient_to_path` "smoothly".** Snap at each corner (all three
    renderers; recommended), or turn smoothly as the schema's
    description says (no renderer does; it would need a turning rate
    the schema does not have). The description changes instead: with
    decision 2, one of the two places this text departs from a word the
    schema states (see "The cost").

    **Decided (2026-12-03):** snap at each corner; the field description
    changes.

11. **Degenerate paths** (three Bevy differences):
    - *A path of no length.* On `w₀` (JS and Swift; recommended), or
      the behavior does nothing below a length of 0.001 (the Bevy
      renderer). Pinned by `no_length`.
    - *A negative speed.* Wrap around the path (Swift; recommended: the
      entity stays on its path), or extrapolate backwards off the path
      (the Bevy renderer, up to one path length for `loop`, two for
      `ping_pong`, without bound for `once`; JS extrapolates without
      bound). Pinned by `reverse_loop` and `back_pacer`.
    - *The facing on a ping-pong's return.* The way it goes (Swift;
      recommended: the schema says "toward movement direction"), or
      the path's order, travelling backwards (the Bevy renderer; JS
      never returns). Pinned by `pacer`.

    **Decided (2026-12-03):** a path of no length holds the entity on
    its first waypoint, a negative speed wraps around the path, and a
    ping-pong faces the way it goes on its return.

12. **Degenerate look-ats** (two Bevy differences):
    - *A target on top of the entity.* Face world +Z when `d` is zero
      (JS and Swift; recommended), or do nothing within 0.01 m (the
      Bevy renderer).
    - *Straight up or down.* The 0.0001 nudge (JS and Swift through
      three.js's rule; recommended: stated exactly), or a roll fixed by
      the Bevy renderer's maths library. Pinned by `skyward` and
      `downcast`.

    **Decided (2026-12-03):** face world +Z for a target on the entity,
    and nudge a look straight up or down.

13. **Degenerate bounces** (two Bevy differences):
    - *A damping above 1.* Clamped to 1 (Swift; recommended: the
      schema gives its range as 0.0-1.0), or each bounce higher than
      the last (the Bevy renderer until its count limit; JS without
      limit).
    - *A gravity of 0 or less.* Held at the top (Swift, and JS at 0;
      recommended), or on the surface (the Bevy renderer).

    **Decided (2026-12-03):** a damping above 1 clamped to 1, and a
    gravity of 0 or less held at the top.

14. **Precision and non-finite numbers** (one Bevy difference). Double
    precision as a SHOULD, with outcomes whose tolerance a float32
    pipeline meets (recommended), against the Bevy renderer's float32
    evaluation, whose time also coarsens after hours of uptime. A
    behavior with a non-finite field SHOULD NOT run; no renderer
    checked, before this RFC's changes.

    **Decided (2026-12-03):** double precision as a SHOULD, outcomes
    with a tolerance a float32 pipeline meets, and a behavior with a
    non-finite field SHOULD NOT run.

## What each implementation changes

- **The JS reference renderer** (`js/src/render.js`), made in the same
  branch as the decisions, so that it passes the outcomes:
  - `path_follow` and `bounce` in closed form from `t`; `ping_pong`
    reverses; `once` stops at the last waypoint; a negative speed
    wraps; `orient_to_path` faces `σ` times the segment, on the way
    back too, through the parents' posed rotation — it used to hand
    three.js's world-space `lookAt` a parent-local point, which is
    wrong under a moved or turned parent;
  - the bounce takes the schema's defaults (3 and 0.7, where it read
    2 and 0.8), keeps `damping` of the energy (rebound speed times
    √damping, where it multiplied the speed by `damping`), clamps it,
    holds at the top for a gravity of 0 or less, and relaunches as
    above;
  - `look_at` locates its target at `t` with every `look_at` left out,
    whatever the entity order, builds its facing against world +Y
    through the parents' posed rotation, and starts each frame from the
    rotation the behaviors before it left (it used to keep the last
    aim when its target was gone);
  - `orbit` tips its plane by `tilt` (it used to shear the circle along
    Y), falls back to +Y for an axis of no length (the entity used to
    sit on the centre) and reads `center_point` only without `center`;
  - `bob` normalizes its axis (the amplitude used to scale with the
    axis's length);
  - an ext-cinematography camera turns its −Z for `look_at` and
    `orient_to_path`;
  - a behavior with a non-finite field does not run;
  - as the Swift package reads them: a numeric field that is not a
    number takes its default, an unknown `mode` reads as `loop`, only
    an object counts as a camera, and `center` is set only as a name or
    an integer.
  `js/test/motion-outcomes.test.mjs` runs the three outcome files
  against the renderer's behavior code as the viewer's frame loop ticks
  it; its `todo` is off.
- **The Swift package** (`swift/Sources/OpenWorldFormat/Behaviors.swift`),
  in five places: a look-at target located with every `look_at` left
  out (an ancestor's aim used to count, and a cycle depended on which
  member was posed first); `center_point` only without `center`; the
  tilt's inclination; a camera entity turning its −Z; and a behavior
  with a non-finite field, which no longer runs. It passes every
  outcome, nothing skipped.
- **The Bevy renderer** (raised with its maintainers), per the
  decisions: the start direction, the tilt, the facing axis and the
  camera's −Z, world origins for `look_at`, `orient_to_path` built
  against world +Y through the parents and nudged when a segment is
  vertical, the centre read at its authored position, the loop's
  closing leg, the bounce's start and relaunch; a path of no length on
  its first waypoint, a negative speed that wraps, the facing on a
  ping-pong's return; a look-at that aims at a target within 0.01 m and
  nudges straight up and down; a damping clamped to 1 and a gravity of
  0 or less held at the top; double precision (a SHOULD: at least the
  time and the angles derived from it); skipping non-finite fields (a
  SHOULD); `once` landing on the last waypoint (its
  single-precision path walk can miss the end and put the entity back
  on the first waypoint); a bob along +Y when its axis has no length;
  and a `path_follow` whose `mode` is none of the three read as
  `loop`. The Bevy renderer reads behaviors through the Rust reference
  types, where such a `path_follow` fails its tagged variant and lands
  as an unknown behavior, carried and never run; a renderer on those
  types must apply the same reading, running it as a `loop` (the crate's
  deserialization is unchanged for now).
- **Rust, Python, Kotlin:** unchanged. They parse and carry behaviors
  and never pose them. worldwalk on Android draws the world at rest.
- **ext-cinematography:** step 4 of "Exact track evaluation" defers to
  the core's replace and compose, and says a look-at target is read
  with its track sampled and an orbit centre without it. Proposed for
  its version 0.5: a camera entity turns its −Z for `LookAt` and an
  oriented `PathFollow`, the rotation built from the reversed
  direction.

## Field descriptions

The schema is generated from the doc comments on `BehaviorDef` in
`rust/src/behavior.rs`; four shipped copies follow it. With the
decisions taken, these changed and the schema was regenerated, its
copies refreshed (step 4 of "Landing condition"):

| Field | Said | Says |
|---|---|---|
| `Orbit.center` | "mutually exclusive with `center_point`" | that, and that the centre is its authored position, the origin when it does not resolve |
| `Orbit.center_point` | "used if `center` is None" | used when `center` is absent (unchanged in meaning) |
| `Orbit.tilt` | "inclination from the axis plane" | the inclination as constructed above: the plane tips about `−forward`, keeping the radius |
| `Orbit.axis` | "(normalized). Default: Y-up." | any length, normalized when read; in the parent frame; where the orbit starts |
| `LookAt` | "Continuously look at / follow another entity" | turns local +Z toward the target's origin; replaces the rotation |
| `PathFollow.waypoints` | "Ordered waypoints" | absolute positions in the parent frame |
| `PathFollow.mode` | "`loop` wraps back to start, `ping_pong` reverses" | `loop` walks the closing leg back to the first waypoint; `ping_pong` reverses at each end; `once` stops at the last waypoint |
| `PathMode` | "Path follow loop mode." | that, and each mode in a sentence: `once` goes to the last waypoint and stays there (the variants stay undocumented, so the schema keeps a plain `enum`) |
| `PathFollow.orient_to_path` | "Smoothly interpolate rotation toward movement direction" | faces the way it goes, snapping at each corner |
| `Bounce.height` | "Height of initial/max bounce" | the height it is dropped from, above `surface_y` |
| `Bounce.damping` | "Energy retained per bounce (0.0-1.0)" | that, clamped to `0..=1`; a rebound's speed keeps √damping |

## Conformance

[`conformance/outcomes/behaviors.json`](../../conformance/outcomes/behaviors.json)
pins `conformance/behaviors.json` — whose entities stay as they are,
since the website and the gallery show them — at t = 0, mid-segment, a
corner, the loop's closing leg and a second lap, the ping-pong's turn
and its return (at t = 3.5, the one time where a path that walks its
first segment again stands elsewhere; at 4, 6 and 7 the two coincide),
`once` before and after its end, a bounce mid-fall, during its first
rebound rising and falling, at its apex, late in the cycle and after
the relaunch, the orbit about +X backwards, and `orbiter_entity`,
tilted 15°, with the `watcher` that aims at it.

[`conformance/motion.json`](../../conformance/motion.json) is a new
world for the harder cases, and
[`conformance/outcomes/motion.json`](../../conformance/outcomes/motion.json)
its outcomes: a look-at under a parent turned 90°, listed before the
moving target it aims at; `[look_at, spin]` and `[spin, look_at]`; an
orbit naming both a centre that bobs and a point (deliberately against
the writer rule, to pin the reader), aiming at that centre; orbits
about +Z backwards, an oblique axis and −Y (the `up` switch); a loop at
a negative speed; a path that bounces and a bounce that bobs; a bounce
on the schema's defaults; paths of one waypoint and of no length;
look-ats straight up and straight down at 3 m and 5.5 m; an oriented
ping-pong, forwards and at a negative speed; the look-at target rule —
`spotter` aiming at a `barrel` whose `turret` aims at a moving
`player`, so the barrel is read on the turret's authored rotation, and
`lead` (orbiting, listed first) and `follower` aiming at each other;
`tilted_bob`, a bob along `[2, 0, 0]` with a phase on an entity turned
90°, which moves 0.5 m along the parent's X and not its own;
and `axisless_orbit`, an orbit about `[0, 0, 0]`, which falls back to
+Y.

The cameras are ext-cinematography's, so they have a world and an
outcome file of their own, which a renderer without the extension
skips: [`conformance/cinematography-motion.json`](../../conformance/cinematography-motion.json)
and [`conformance/outcomes/cinematography-motion.json`](../../conformance/outcomes/cinematography-motion.json),
listed with the extension's cases for 0.5. `slate_cam` aims at a
moving runner, `dolly_cam` rides an oriented loop, `crane_cam` aims
straight down (the nudge on `−d` puts its up toward world −Z) and
`blind_cam` at a target on its own origin (its −Z down world −Z).

The assertions are two new kinds, defined in
[`conformance/README.md`](../../conformance/README.md): `posed` and
`posed_origin`. They have the shape of ext-cinematography's `pose` and
`origin` but not their meaning: every behavior is applied, and a
rotation compares by the angle between the two rotations, so any Euler
triple naming the same rotation passes; positions and scales compare
component by component. Their tolerance is 1e-4 m (and 1e-4 of scale)
and 1e-3°: the generator's float32 mode, which rounds the fields, the
time and every operation to float32, measures a worst error of
3.0e-6 m and 1.3e-5° over all 105 assertions, so the tolerance leaves
a float32 renderer a margin of over thirty, while every defect the JS
renderer had before its fix was at least 1.8 mm or 2.9° off. The expected numbers come from
[`conformance/outcomes/generate-motion.mjs`](../../conformance/outcomes/generate-motion.mjs),
an evaluator written from this RFC's formulas, sharing no code with any
reference; it regenerates the three files byte for byte.

The Swift package and the JS renderer, ticked at 60 frames a second as
its frame loop ticks it, pass all 105. `lead` and `follower` passed in
both references before their changes; they pin the rule against an
order-dependent read. Before its changes the Swift package missed
`spotter` at t = 1 and t = 2.5 (it read the barrel on the turned turret,
18.7° and 16.5° off), drew the tilt as a shear and turned a camera's
+Z, and the JS renderer
failed 45 of the 91 assertions there were before the tilt and the
cameras joined (it also turned a camera's +Z):

- 20 `path_follow` poses: 8 off by the overshoot it drops at each
  waypoint (2 mm to 10 cm); 3 where `ping_pong` walks its first segment
  again instead of coming back (3.05 m and 2.03 m off, and a pacer
  facing the wrong way); 2 where `once` replays its last segment
  instead of stopping; and 7 at a negative speed: 5 after t = 0,
  which run off the path without wrapping, and the 2 at t = 0
  (`reverse_loop` and `back_pacer`), where the text's `σ` faces back
  along the first segment and JS faces along it;
- 16 `bounce` heights: stepped integration, the rebound speed scaled by
  `damping` instead of √damping, and the defaults 2 and 0.8 (one of
  them also off in X, its path never coming back);
- 5 look-at rotations: 3 (45°, 63° and 3° off) where the entity is
  aimed before its target is posed in that frame, so it reads the
  target at its authored position, and `spotter`'s 2 (18.7° and 16.5°),
  which read the barrel on the turned turret;
- 2 `bob` positions (0.25 m and 0.43 m): `tilted_bob`'s amplitude
  scales with its axis's length;
- 2 `orbit` positions (1 m): `axisless_orbit` sits on its centre.

## The cost

No new fields and no new kind, so the minor-version rule does not
apply. [Versioning](../versioning.md) rule 2 asks for a major version
"when meaning changes". The meanings settled here were never stated:
the spec said "as their fields say", the three renderers already drew
them three ways, and where the schema speaks — "inclination", "energy
retained", "reverses" — this text states its words rather than
changing them, with one exception: `orient_to_path` snaps where the
schema says "Smoothly interpolate" (decision 10), because no renderer
has ever drawn it smoothly and the schema has no turning rate to do so
with; the description changes to match what is drawn. A version-3 reader that draws the old way keeps every
field of the world and draws its motion differently, as two renderers
already did; no data is dropped and nothing is misread as something
else, which is what rule 2 guards against. The point closest to a
change of meaning is the tilt, and decision 2 settled that it does
not call for a major version.

The doc comments above changed and the schema was regenerated with its
four copies, after the decisions. The JS renderer's bounces, `ping_pong`
and `once` paths, look-ats at moving targets, tilted orbits (the
gallery's eighteen tilted orbiters among them) and cameras' −Z draw
differently — a JS release, and the gallery's moving worlds change with
it. The Swift package changes in the five places listed.
ext-cinematography takes a version step, 0.4 to 0.5, for the cameras'
−Z and their cases. The Bevy renderer's changes
are listed above, for its maintainers.

## Landing condition

Per [CONTRIBUTING](../../CONTRIBUTING.md), two implementers' sign-off:

1. The maintainer decides the open points — done on 2026-12-03, every
   recommendation taken; the text and the outcomes follow, the tilt's
   and the camera's outcomes among them.
2. The JS reference renderer passes the three outcome files in CI: done, the
   `todo` is off `js/test/motion-outcomes.test.mjs`. The JS
   implementer's sign-off is still to come.
3. A second renderer draws it: the Swift package passes the outcomes
   with its five changes; worldwalk on Apple, which draws with it, picks
   them up in its own release, and that renderer's sign-off is still to
   come. The Bevy renderer follows through its maintainers.
4. The field descriptions change and the schema is regenerated, its
   shipped copies refreshed: done. LocalGPT's world-types takes the
   same `BehaviorDef` and `PathMode` doc comments, so its schema
   snapshot test stays in step with this crate's: still to do, on the
   LocalGPT side, once this lands.
5. ext-cinematography takes the version step to 0.5 carrying the −Z
   sentence and `conformance/outcomes/cinematography-motion.json`,
   when this RFC lands, together with
   [rfcs/camera-parents.md](camera-parents.md), once both land; until then the sentence reads "proposed" on
   the 0.4 page.

Until then the status reads "proposed", as the pivots RFC read until
a second renderer drew it.
