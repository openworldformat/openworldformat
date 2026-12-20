# The world document (L0)

A world document — `manifest.json`, or a snapshot — is a self-contained
description of a world: its entities, their shapes and materials, the
lights, the environment, the sound, and how the world behaves. Its data
model is [`world.schema.json`](../schema/world.schema.json); this page
states the rules the schema cannot.

## Conventions

Every renderer follows these, so two renderers draw the same geometry and lighting intent, within their own tone mapping pipelines (the format does not pin exposure or ACES/Reinhardt output transforms):

- Positions are world units (meters at 1:1 scale), **Y up**.
- Rotations are **intrinsic** XYZ Euler angles in **degrees** (applied in X, Y, Z order relative to the local moving frame).
- Colours are RGBA in `0..=1`, **sRGB-encoded**, except `emissive`,
  which is **linear** (values above 1 glow).
- A colour's alpha is its opacity. Without `alpha_mode`, a material
  whose colour alpha is below 1 is drawn **blended**, as `blend` would
  draw it, and one at 1 is opaque; `alpha_mode` set says otherwise —
  `opaque` ignores the alpha, `mask` cuts at its threshold, `add` and
  `multiply` blend their own way. `conformance/materials.json` pins the
  translucent colour with no mode beside the four modes.
- Directional light intensity is **lux**; point and spot lights are
  **lumens**; spot angles are **radians**. (Renderers SHOULD convert spot light lumens to candela using the cone angle at draw time).
- A light that leaves out `intensity` has **1 000**, the schema's
  default: 1 000 lux for a directional light, 1 000 lumens for a point
  or a spot light. A reader draws an `intensity` below 0 as 0, no
  light; intake still accepts such a value, and the document keeps it
  as written.
- Asset paths are relative to the package's `assets/` folder: `brick.png`,
  never `assets/brick.png` (proposed: [the package](package.md), "Assets").

The format names no engine. Which renderer drew a world is not part of
the world.

## Identity: every entity has an id and a name

An entity has a stable numeric `id` (monotonic, never reused within a
world) and a unique, human-readable `name`. Cross-entity references —
behaviors, parenting, audio attachment, orbit centers — may be written
by **name** (what authors and models produce) and MUST be resolved to **id**
at ingestion time against the fold-so-far; saved worlds always contain ids. Delaying
name resolution until fold time is strictly forbidden because it breaks log determinism
when entities are renamed. Never address entities by array
position: positions are a serialization detail, ids are the contract.

A world's `next_entity_id` is where the next id comes from. Its
effective value is the larger of what the manifest declares and one past
its largest id, and it never goes down: deleting the newest entity does
not free its id.

**The reference fields are marked in the schema.** Every field that
holds an entity reference carries an `x-entity-ref` annotation in
[`schema/world.schema.json`](../schema/world.schema.json) —
`"bindable"` where a name is accepted at intake (it MUST bind to an id
at ingestion), `"id"` where only the numeric form is valid — and
[`schema/entity-refs.json`](../schema/entity-refs.json) is that list,
generated. Name binding, merge rewriting ([the session log](session.md),
"The merge rules, exactly") and ingestion validation MUST read every
field the list names: when the format gains a reference field, the
marker is how the five references all see it, instead of five
hand-written lists drifting apart. Extension schemas
([`schema/extensions/`](../schema/extensions/)) mark their reference
fields the same way, and the list carries them with the path rooted at
the extension's namespaced key — `ext-cinematography`'s
`camera.aim_entity` binds, rewrites and validates exactly like
`parent`, through the same list.

## Entities

An entity is a transform, and any of: a shape, a material, a light,
audio, behaviors, triggers, modulations, an instanced creation, or a
mesh asset reference. All the optional parts are independent — a light
can have no shape; an audio emitter can be invisible.

### Shapes are parametric

`Cylinder(radius, height)`, not triangles. Parametric shapes survive
round-trips unchanged: an editor reads `radius: 0.2, height: 3.0` and
edits exactly those numbers. Baking to meshes is what **exports** do
(glTF); it is never what the source document does.

Complex geometry is a **mesh asset reference**: a relative path, the
SHA-256 of the file, an optional node within it, and per-node overrides
(hide, recolour) applied to named nodes of that asset for this entity
only.

### The geometry of the shapes

The shapes are `Cuboid`, `Sphere`, `Cylinder`, `Cone`, `Capsule`,
`Torus`, `Plane`, `Pyramid`, `Tetrahedron`, `Icosahedron`, `Wedge` and
`Prism`. The schema states each one's parameters and
defaults; the geometry is stated here, not inherited from any engine.
Two renderers drawing a shape from its parameters have more to disagree
about than its dimensions — which way a wedge faces, where an apex is,
the plane a torus lies in — and each of those has been disagreed about
by this format's own renderers. The common rules, then each shape:

- **Origin and axes.** Every shape is centred on the origin of its
  bounding box, with its axis of symmetry along local +Y where it has
  one; the conventions above apply (Y up, metres).
- **Winding.** Every face winds counter-clockwise seen from outside
  (outward normals). A plane's front face is +Y.
- **Segments.** Shapes of revolution — sphere, cylinder, cone, capsule,
  torus — are drawn with at least 24 segments around their axis, and the
  phase of a ring around the axis is the renderer's: none of their rim
  vertices is pinned, only their bounds and the points on the axis.
  Every other shape is drawn flat, with exactly the vertices stated.
- **Bounds.** A shape's box is stated with it, as half-extents; the
  references' `local_aabb_half` is that box, conservative where the
  exact extent is smaller.

| Shape | Geometry |
|---|---|
| `Cuboid { x, y, z }` | The box `[−x/2, x/2] × [−y/2, y/2] × [−z/2, z/2]`. |
| `Sphere { radius }` | Centred, with vertices at the poles `(0, ±radius, 0)`. Box (radius, radius, radius). |
| `Cylinder { radius, height }` | Axis +Y, flat caps at y = ±height/2. Box (radius, height/2, radius). |
| `Cone { radius, height }` | A base disc of `radius` at y = −height/2 and the apex at `(0, height/2, 0)`. Box (radius, height/2, radius). |
| `Capsule { radius, half_length }` | A cylinder of `radius` from y = −half_length to +half_length, closed by hemispheres; poles at `(0, ±(half_length + radius), 0)`. Box (radius, half_length + radius, radius). |
| `Torus { major_radius, minor_radius }` | The ring lies flat in the XZ plane, around +Y: the tube's centre circle has radius `major_radius` at y = 0 and the tube radius `minor_radius`, so `(major_radius ± minor_radius, 0, 0)` and `(major_radius, ±minor_radius, 0)` are on it. Box (major + minor, minor, major + minor). |
| `Plane { x, z }` | The rectangle `[−x/2, x/2] × {0} × [−z/2, z/2]`, front face +Y. Box (x/2, 0, z/2). |
| `Pyramid { base_x, base_z, height }` | The base `[−base_x/2, base_x/2] × [−base_z/2, base_z/2]` at y = −height/2 and the apex `(0, height/2, 0)`: four side triangles and a two-triangle base, outward. Box (base_x/2, height/2, base_z/2). |
| `Tetrahedron { radius }` | The regular tetrahedron with circumradius `radius` whose vertices are the four cube corners with an even number of negative coordinates: `radius·(±1, ±1, ±1)/√3` for `(+,+,+)`, `(+,−,−)`, `(−,+,−)` and `(−,−,+)`. Exact extent ±radius/√3 on every axis; box (radius, radius, radius). |
| `Icosahedron { radius }` | The regular icosahedron with circumradius `radius` on the three golden rectangles: vertices `(±1, ±φ, 0)`, `(0, ±1, ±φ)` and `(±φ, 0, ±1)` scaled by `radius/√(1 + φ²)`, φ the golden ratio. Exact extent ±radius·φ/√(1 + φ²) (0.851·radius) on every axis; box (radius, radius, radius). |
| `Wedge { x, y, z }` | Half a box cut diagonally: a right-triangle profile with its vertical face at x = −x/2 (full height, y from −y/2 to +y/2), its base at y = −y/2 (x from −x/2 to +x/2) and its slope from `(−x/2, +y/2)` down to `(+x/2, −y/2)`, extruded along Z from −z/2 to +z/2. Its six vertices are `(−x/2, ±y/2, ±z/2)` and `(+x/2, −y/2, ±z/2)`. Box (x/2, y/2, z/2). |
| `Prism { sides, radius, height }` | A right prism on a regular polygon with `sides` sides, 3 to 8 (6 is the hexagonal prism, 5 the pentagonal one); `sides` is its only segment parameter. Axis +Y, flat caps at y = ±height/2. `radius` is the circumradius, centre to vertex: cap vertex *i* sits at `(radius·cos θ, ±height/2, −radius·sin θ)` with θ = 2π·i/sides — the first vertex on +X, the ring counter-clockwise seen from above. Each side is one planar quad, each cap a fan from vertex 0, all outward, sides flat-shaded. Box (radius, height/2, radius), the inscribing cylinder's. |

[`conformance/geometry/shapes.json`](../conformance/geometry/shapes.json)
pins this table: for one instance of every shape, the exact bounds, the box, and
landmark points that must be vertices of a renderer's mesh — an apex, a
wedge's six corners, a torus's equator, a prism's first vertex, a
polyhedron's orientation. The reference renderer runs it in CI, the Rust
reference checks the boxes, and any renderer can run it; a renderer
whose mesh fails a landmark is drawing a different shape, whatever its
dimensions say.

**The prism is a core shape.** It entered draft 0.3 as experimental,
under the ladder [profiles](profiles.md) sets for extensions applied to
a core shape, with one renderer drawing it (the reference three.js
viewer), and left experimental once two more renderers built it from
this table: LocalGPT's Bevy renderer, whose tests check the mesh against
the box, and worldwalk's on RealityKit and on Android, whose Android
tests run the geometry fixture. A Viewer-profile claim draws it like any
other shape, and [`conformance/prism.json`](../conformance/prism.json)
is part of the Viewer suite. A reader older than the shape skips it —
must-ignore, never an error. The RFC is
[`rfcs/history-exports.md`](rfcs/history-exports.md).

### Reuse: creations and instances

A creation is a named, reusable tree of entities. An entity with
`instance_of` places a copy; its overrides are patches keyed by part
name (add, reshape, recolour, remove). Instances expand to parts named
`<instance>/<part>`, in a fixed order, so renderers agree on the result.

### Behavior and triggers

Behaviors (`orbit`, `spin`, `bob`, `look_at`, `pulse`, `path_follow`,
`bounce`, `swing`) are declarative constraints that run from load,
referencing other entities by id. Each is a function of folded time,
evaluated from the entity's authored transform — `spin` turns by
`speed × t + phase` degrees, `swing` by `amplitude × sin(2π × frequency
× t + phase)`, `pulse` scales by `min + (max − min) × (sin(2π ×
frequency × t + phase) + 1) / 2`, `bob` and `orbit` as their fields say
(stated under "The motion behaviors" below, proposed) — so a seek
lands where the clock says and two renderers agree. `spin`,
`pulse` and `swing` act about a **pivot**: a point in the entity's local
frame, the frame its shape is defined in, in metres before the
transform's scale, the origin by default. The pivot stays where the
authored transform put it and the rest of the entity turns or scales
around it — `[0, -height/2, 0]` makes a wheel of a spin and keeps a
breathing thing on the ground, `[0, height/2, 0]` hangs a swing from its
top. An entity's behaviors apply in array order, each from what the
ones before it left. A behavior kind a reader does not know is carried
and never run, as any unknown field is; the entity still draws
([rfcs/pivots-and-swing.md](rfcs/pivots-and-swing.md)).

Triggers wait for an event (`start`, `click`,
`proximity`, `area_enter`, `area_exit`, `collision`, `timer`) and run an
action (`show_text`, `show`, `hide`, `toggle`, `remove`, `animate`,
`teleport`, or a host action). Actions a renderer doesn't understand are
skipped, never fatal.

#### The motion behaviors

This section is proposed. It states the decisions of
[rfcs/motion-behaviors.md](rfcs/motion-behaviors.md), taken on
2026-12-03, and stays proposed until that RFC's implementers sign off;
[`conformance/outcomes/behaviors.json`](../conformance/outcomes/behaviors.json)
and
[`conformance/outcomes/motion.json`](../conformance/outcomes/motion.json)
pin it, with the kinds and tolerance
[`conformance/README.md`](../conformance/README.md) defines.

You MUST evaluate each motion behavior in closed form from `t`, the
seconds of folded time since load: a pose at `t` MUST NOT depend on the
frames drawn before it, on the order the entities are listed in, or on
the order you evaluate them in. You SHOULD evaluate in double precision;
the defaults are the decimal values 9.8 (`gravity`) and 0.7 (`damping`),
whatever float32 value the schema prints. The orbit's axis,
`center_point`, the waypoints and `surface_y` are in the entity's parent
frame, the frame its `transform` is written in. A `center` or `target`
that does not resolve is missing. You SHOULD NOT run a behavior with a
non-finite field (a reader may parse `1e400` as infinity): the pose
stays as the behaviors before it left it. That comes first; the
fallbacks below for an axis or a path of no length apply to finite
fields. A length is `√(x² + y² + z²)` computed in double precision, so
a vector whose squares overflow, such as `[1e200, 0, 0]`, has an
infinite length.

Behaviors apply in array order, each from what the ones before it left:
`orbit` and `path_follow` replace the position (`path_follow` with
`orient_to_path` the rotation too), `bounce` the position's Y and
`look_at` the rotation; `spin`, `swing`, `pulse` and `bob` compose onto
what they are given. `spin` and `swing` multiply the rotation they are
given, on its right, by their turn about their axis in the entity's
local frame. `bob` adds `amplitude × sin(2π × frequency × t +
radians(phase))` along its axis made unit length, in the parent frame,
to the position; an axis whose length is 1e-12 or less, or overflows,
bobs along `[0, 1, 0]`.

- **`orbit`** places the entity on a circle. Its centre `c` is, while
  `center` is set, the `center` entity's authored `transform.position`,
  or the origin when `center` does not resolve; without `center`,
  `center_point`; else the origin. A writer MUST NOT set both. With `a`
  the unit `axis` — `[0, 1, 0]` when its length is 1e-12 or less, or
  overflows — `up = [0, 1, 0]` when `|a.y| < 0.99` and `[1, 0, 0]`
  otherwise, `right = normalize(up × a)`, `forward = a × right` and `θ =
  radians(speed × t + phase)`, the position is `c + radius × (right ×
  cos θ + forward × sin θ)`: about +Y it starts on +Z of the centre and
  a positive speed turns it toward +X. A zero radius puts it on the
  centre, a negative one on the opposite point, a negative speed runs
  the circle the other way. The orbit's `tilt` tips the plane, keeping
  the radius: `right` becomes `right × cos(radians(tilt)) + a ×
  sin(radians(tilt))` in the formula above.
- **`look_at`** turns the entity's local +Z toward its target, local +Y
  as near world +Y as it can be. Take the eye from the pose the
  behaviors before it left, composed into world space through the posed
  parents. Locate the target's origin in world space at the same `t`
  with every `look_at` left out — the target and its whole ancestor
  chain posed as if no entity had a `look_at`, so an `orient_to_path`
  among them reads its parents without theirs too — so no reference
  loops back. Let `z` be the unit direction from eye to target, `[0, 0,
  1]` when they coincide; when `z` is parallel or antiparallel to +Y,
  add 0.0001 to its Z and renormalize it. The rotation is the parents'
  posed world rotation undone, times the rotation whose columns are `x =
  normalize([0, 1, 0] × z)`, `z × x` and `z`. A missing target leaves
  the rotation as it was.
- **`path_follow`** moves at `speed` metres a second along its
  waypoints, absolute points in the parent frame, joined by straight
  segments `wᵢ → wᵢ₊₁` — for `loop`, with a closing segment from the
  last waypoint back to the first; a reader that runs the behavior reads
  a `mode` other than `loop`, `ping_pong` and `once` as `loop`. With `L`
  the path's length and `s = speed × t`, the distance `u` from the first
  waypoint and the direction of travel `σ` are, for `loop`, `u = s mod
  L` (in `[0, L)`) and `σ = sign(speed)`; for `ping_pong`, with `v = s
  mod 2L` (in `[0, 2L)`), `u = v` and `σ = sign(speed)` while `v ≤ L`,
  and `u = 2L − v` and `σ = −sign(speed)` after; for `once`, `u = s`
  clamped to `[0, L]`, so it stays on the last waypoint once there, and
  `σ = sign(speed)`; `sign(0)` is +1. A negative speed thus runs a
  `loop` or a `ping_pong` backwards around its cycle and holds a `once`
  on its first waypoint. The entity stands on the first segment whose
  cumulative end `L₀ + … + Lᵢ` is at least `u` (the last segment if none
  is), at fraction `(u − L₀ − … − Lᵢ₋₁) / Lᵢ`, at most 1, and 0 on a
  segment of no length. With `orient_to_path` its local +Z takes, at
  every `t`, `σ` times the chosen segment's unit direction, carried into
  the world by the parents' posed rotation and built as for `look_at`;
  it snaps at each corner. On a chosen segment of no length the rotation
  is left as the behaviors before it left it. So between corners local
  +Z points the way the entity is going, on a `ping_pong`'s way back
  too; at an instant on a corner, including t = 0 at a negative speed,
  it is `σ` times the chosen segment's direction, which need not be the
  way the entity is about to go. With fewer than two waypoints the
  behavior does nothing; a path of no length (`L` at or under 1e-9, or
  overflowing) holds the entity on its first waypoint, its rotation
  untouched.
- **`bounce`** drops the entity from rest at `surface_y + height` under
  `gravity` and bounces it on `surface_y`, setting Y only. A height of 0
  or less puts it on `surface_y`, whatever else holds; otherwise, at `t`
  of 0 or less or with a gravity of 0 or less, it is held at
  `surface_y + height`. With `v₀ = √(2 × gravity × height)`, it falls for `v₀ /
  gravity`; rebound `k` leaves the surface at `v₀ × √damping^k` —
  `damping`, clamped to `[0, 1]`, is the energy a bounce keeps, so
  rebound `k` peaks `height × damping^k` above the surface — and follows
  its parabola back down. When the next rebound would be slower than 0.1
  m/s, the bounce relaunches at the first rebound's speed instead: it
  never settles. A damping of 0, or a first rebound already slower than
  0.1 m/s, drops it once and leaves it on the surface.

### Audio and performance

Audio is procedural descriptions (wind, rain, water with a turbulence
parameter…) or asset samples, ambient or spatial. Soundtracks carry
analysis curves (BPM, sections, energy and stem envelopes) and
modulations bind entity properties to signals (`energy`, `bass`,
`beat`, stems) — so a world can *perform* a piece of music without
shipping the recording.

## Scene-wide settings

Environment (background, ambient, fog), camera, avatar (spawn point,
point of view, speed), tours (named waypoint sequences), the ambient
soundscape (`ambience`), the soundtrack, creations and the world's
`meta` are part of the document, not renderer state — and each is
reachable by an edit (`ModifyWorld`, [the session log](session.md)).
`meta` and each creation definition MAY carry `ext-*` keys beside their
fields, as an entity and the environment do. Your fold MUST carry them
like every other field ([the session log](session.md), "The fold is
total"), whether or not you know the extension. The sky, an hour that
can move and values by hour ride on the environment, and the sun on one
directional light, in the proposed
[`ext-atmosphere`](extensions/atmosphere.md); the core environment
values, that light's `direction` and `intensity` and `meta.time_of_day`
hold its at-rest copies, so, with true copies, a reader without it
draws the world at its start hour.
