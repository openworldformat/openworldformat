# The atmosphere extension (`ext-atmosphere`), version 0.1

**Status: experimental.** This page states the shape;
[`schema/extensions/ext-atmosphere.schema.json`](../../schema/extensions/ext-atmosphere.schema.json)
pins the fields. The JS reference package evaluates the hour, the sun
and the keys and is an implementing authority, the conformance
machinery and cases 1 to 12 of its RFC pin them ("Conformance"), and
the five references carry both blocks through the round trip. The
extension leaves experimental when two implementers sign off and a
producer ships a package using it ([CONTRIBUTING](../../CONTRIBUTING.md),
[the registry](registry.json)). The RFC is
[`rfcs/environment-state.md`](../rfcs/environment-state.md).

This page states the 24 decisions of version 0.1, taken on 2026-12-05,
and what follows from them; the RFC keeps the alternatives that were
turned down, with their costs, as the record. Clouds and weather are
not in this version ("What is not here").

A world can say what its scene holds, but little about the conditions
it sits in. The core environment holds a background colour, an ambient
light and a fog; `meta.time_of_day` holds an hour no reader gives a
meaning; a sun is an authored directional light that never moves. This
extension adds a sky with a preset label and two colours, an hour that
can move, a sun that can follow the hour, and values that change by
hour.

Everything the extension adds rides under the `ext-atmosphere` key in
two places — on the environment (the sky, the `time_of_day` block and
the keys) and on one directional light entity (the sun) — so the core
rule, ignore what you do not understand and never reject a package for
it, makes the block harmless to any conforming reader: a reader without
the extension draws the core environment and the authored lights, which
a producer writes as the world at its start hour ("The at-rest
copies"), and a reader with it draws the same frame at load and the day
running from there. A package carrying the block declares `ext-atmosphere`
in `package.json`'s `extensions` ([the package](../package.md), "Exports
from other systems"), which a reader without it can warn on.

**Terms.** A reader *claims* the extension when it implements this
page's evaluation and says so, as a reference does in the registry's
`implementations`; an *implementing authority* is an authoring
authority that claims it. *The `time_of_day` block* is the object in the
environment's `ext-atmosphere`; `meta.time_of_day` is the core number.
The block's value at `t` is *the hour*; `t` is the seconds of folded time since
load. `U` is the upward component of the direction toward the sun, so
the sun is above the horizon while `U > 0`. The *at-rest copies* are the
core values that hold what the block gives at `t = 0`.

## What it adds

On the environment:

```json
"environment": {
  "background_color": [0.85, 0.55, 0.35, 1.0],
  "ambient_color": [1.0, 0.6, 0.3, 1.0],
  "ambient_intensity": 400,
  "fog_color": [0.8, 0.75, 0.7, 1.0],
  "fog_density": 0.012,
  "ext-atmosphere": {
    "sky": { "preset": "sunset",
             "zenith_color": [0.25, 0.3, 0.6, 1.0],
             "horizon_color": [0.85, 0.55, 0.35, 1.0] },
    "time_of_day": { "start_hour": 17, "rate": 60 },
    "keys": [
      { "hour": 0,  "ambient_intensity": 50,  "fog_density": 0.0,   "sun_illuminance": 0 },
      { "hour": 6,  "ambient_intensity": 200, "fog_density": 0.02,  "sun_illuminance": 2000 },
      { "hour": 12, "ambient_intensity": 300, "fog_density": 0.0,   "sun_illuminance": 10000 },
      { "hour": 17, "ambient_intensity": 400, "fog_density": 0.012, "sun_illuminance": 8000 }
    ]
  }
}
```

On the sun, an ordinary root directional light with no shape:

```json
{ "id": 12, "name": "sun",
  "light": { "light_type": "directional", "intensity": 8000,
             "direction": [0.9659, -0.2241, -0.1294] },
  "ext-atmosphere": { "sun": { "latitude_deg": 30, "declination_deg": 0,
                               "illuminance": 10000 } } }
```

`meta.time_of_day` is 17. The light's `direction` and `intensity`, the
`ambient_intensity` and `fog_density`, `background_color` and
`meta.time_of_day` are the at-rest copies of this world at 17:00.
Printed vectors on this page are rounded to four places; a world holds
them unrounded, since rounded so the sketch's `direction` is 0.002°
from the beam, over the copy tolerance.

### The block on the environment

| Field | Type | Default | Rule |
|---|---|---|---|
| `sky` | object | absent | the sky's label and colours ("The sky") |
| `time_of_day` | object | absent: start 12, rate 0 | the hour and how it moves ("The hour") |
| `keys` | list of keys | absent: no keys | values by hour ("The keys") |

The sky:

| Field | Type | Default | Rule |
|---|---|---|---|
| `preset` | string | absent | the name of the tool choice that produced these values, free text; a reader MUST NOT derive any value from it |
| `zenith_color` | sRGB RGBA, four numbers in [0, 1] | absent | the sky's upper stop |
| `horizon_color` | sRGB RGBA, four numbers in [0, 1] | absent | the sky's lower stop; while the sky or a key carries it, `background_color` is only its copy |

The `time_of_day` block:

| Field | Type | Default | Rule |
|---|---|---|---|
| `start_hour` | number in [0, 24] | `12` | the hour at `t = 0`; 24 reads as 0; writers MUST write it |
| `rate` | number | `0` | hours of the day per hour of folded time: 0 stands still, 1 is real time, 60 is a 24-minute day, negative runs backwards |

A key:

| Field | Type | Rule |
|---|---|---|
| `hour` | number in [0, 24) | the hour the key's values hold at; keys are strictly increasing by `hour` |
| `background_color` | sRGB RGBA | keys the core `background_color`; not beside a `horizon_color` ("The sky") |
| `zenith_color` | sRGB RGBA | keys the sky's upper stop |
| `horizon_color` | sRGB RGBA | keys the sky's lower stop |
| `ambient_color` | sRGB RGBA | keys the core `ambient_color` |
| `ambient_intensity` | number | keys the core `ambient_intensity`, in its units |
| `fog_color` | sRGB RGBA | keys the core `fog_color` |
| `fog_density` | number | keys the core `fog_density`, in its meaning |
| `sun_illuminance` | number, lux, ≥ 0 | replaces the sun block's `illuminance` by hour |
| `sun_color` | sRGB RGBA | replaces the sun block's `color` by hour |

Every field of a key but `hour` is optional, and a key carries any of
them.

### The block on the sun's light

The sun is a directional light entity carrying
`"ext-atmosphere": {"sun": {…}}`:

| Field | Form | Type | Required | Absent reads as |
|---|---|---|---|---|
| `illuminance` | both | number, lux, ≥ 0 | yes | the block is skipped |
| `color` | both | sRGB RGBA | no | the light's colour stands |
| `altitude_deg` | fixed | number in [−90, 90] | yes, with `azimuth_deg` | — |
| `azimuth_deg` | fixed | number | yes, with `altitude_deg` | — |
| `latitude_deg` | hour | number in [−90, 90] | writers MUST write it | `0` |
| `declination_deg` | hour | number in [−90, 90] | no | `0` |

A block that carries `altitude_deg` or `azimuth_deg` is the fixed form;
any other block is the hour form. A block uses exactly one form.

The defaults in these tables, and the "Absent reads as" column, are what
a reader does with a block it meets; a writer still owes the fields
marked MUST, and an implementing authority refuses a block without them
("Intake").

### Where the blocks sit, and how edits reach them

The environment is one whole value in every committed op: an authority
merges `SetEnvironment`'s `env`, and a `ModifyWorld`'s `environment`,
into the current value as a JSON Merge Patch ([the session
log](../session.md), "Authoring"), so the environment's `ext-atmosphere`
block merges member by member — a patch that changes only
`time_of_day.rate` leaves the sky and the keys as they were, and a patch
that carries `keys` replaces the list whole, as a merge patch replaces
any array — and the op commits the merged whole. Two branches that change different parts of the block can
therefore undo each other on a merge, as for the core's environment
fields. A
`ModifyEntity` that carries the light's `ext-atmosphere` key replaces
that block whole, and one `ModifyEntity` changes the sun block and the
light's copies together. The block is document state: it reaches
`manifest.json`, and a viewer reads it from the head alone.

## The frame and the sun's direction

East is +X, up is +Y, north is −Z: [`ext-h3`](h3.md)'s cell frame (+X
east, +Y up, +Z south) and the core's right-handed, Y-up conventions. A
vector toward the sun is `(E, U, −N)`; the light shines along its
negation. Both forms are evaluated in world space.

**The fixed form.** `altitude_deg` (above the horizon) and
`azimuth_deg` (clockwise from north seen from above):

```
E = cos(alt) · sin(az)
N = cos(alt) · cos(az)
U = sin(alt)
```

The hour is not read.

**The hour form.** `latitude_deg` φ, north positive; `declination_deg`
δ, the sun's angle north of the sky's equator — 0 at an equinox, about
+23.4 at the northern midsummer; and the hour angle, the sun's progress
from noon, `h = 15° × (hour − 12)`:

```
E = −cos δ · sin h
N =  cos φ · sin δ − sin φ · cos δ · cos h
U =  sin φ · sin δ + cos φ · cos δ · cos h
```

At the equator on an equinox the sun rises due east at 6, stands
overhead at 12 and sets due west at 18. At latitude 30 and declination
0 the hour form at noon gives altitude 60 and azimuth 180, the same sun
as the fixed form with those angles: both beams are (0, −0.8660, −0.5).
The sketch's sun, latitude 30 at hour 17, has the beam (0.9659, −0.2241,
−0.1294).

**The latitude.** `latitude_deg` is authored and never read from
`ext-h3`: an invented world placed on the grid keeps its own sun, and no
reader of this extension needs an H3 library. A writer whose package
declares an `ext-h3` frame SHOULD write the frame cell's latitude as
`latitude_deg`.

## The hour

```
hour(t) = wrap(start_hour + rate × t / 3600)
wrap(x) = x − 24 × floor(x / 24), and a result of 24 reads as 0
```

The result is in [0, 24). (In double arithmetic `wrap` of a tiny
negative number returns exactly 24, hence the clause.) Hours compare on
the 24-hour circle. The hour is a closed-form function of `t`, the same
`t` the behaviors use ([the world document](../world.md), "Behavior and
triggers"): a seek lands on the hour the formula gives, a replay agrees
with every moving entity, nothing is stepped per frame, nothing reads
wall-clock time, and no op is written as the day passes. Only the
authored start and rate are stored.

`start_hour` 0 and `rate` 60 give hour 6 at `t` = 1800 and hour 9 at
`t` = 1980. Start 22, rate 60 give hour 8 at `t` = 600; start 1, rate
−60 give hour 23 at `t` = 120; start 3.3, rate −1.1 give hour 0 at `t` =
10 800, compared on the circle.

**An edit to the day.** An edit to `rate` or `start_hour` re-bases the
whole day for every reader at once: start 6, rate 60 gives hour 16 at
`t` = 600; setting the rate to 0 then gives hour 6, and to 30 gives
hour 11. To stop the day where an author sees it, the edit writes the
hour reached as `start_hour` and 0 as `rate` together — start 16, rate
0 holds hour 16 — and the hour reached depends on that author's `t`.

**A save in mid-day.** A producer MAY write the hour it had reached as
the new `start_hour` on save, with the at-rest copies, so a saved world
resumes where it was rather than jumping back to its start hour.

## The keys

Per field: take the keys that carry it, in order of `hour`. One key
gives a constant. Otherwise, between consecutive keys `i` and `j` (the
last key's successor is the first), with

```
span = wrap(hⱼ − hᵢ)
s    = wrap(H − hᵢ) / span
```

at the hour `H` the value is `vᵢ + s × (vⱼ − vᵢ)`, component by
component. A field no key carries keeps its block value (the sun's and
the sky's) or its core value (the environment's).

Colours interpolate in the stored sRGB-encoded numbers, not in linear
light.

With keys at 6 carrying `fog_density` 0 and at 18 carrying 0.02, the
density is 0.01 at hour 12, 0.01 at hour 0 across the wrap, and 0.015 at
hour 21. One key gives its value at every hour.

## The sky

**The label.** `sky.preset` names the tool choice that produced the
values it travels with, so a tool can show it in its picker again.
A reader MUST NOT derive any value from the label: a tool that knows the
name does not re-apply its bundle on open. A writer that changes a value
its preset set SHOULD remove the label or write `custom`.

**The colours.** `zenith_color` and `horizon_color` are the sky's two
stops, both optional and keyable. Where the sky or a key carries
`horizon_color`, `background_color` is only its copy: a reader skips
`background_color` on a key, and a claiming viewer that fills the sky
with one colour uses `horizon_color`. With no `horizon_color`,
`background_color` is keyed as written and stands for the horizon stop.
A viewer that draws a gradient reads an absent horizon stop as the
background and an absent zenith stop as the horizon stop, a flat sky.

## The sun's light

A claiming reader sets the sun light's beam to the derived direction in
world space, its intensity to the block's illuminance after the keys and
the step, and its colour to the block's colour after the keys. It reads
neither the light's `direction` nor the entity's rotation. The light's
shadows stay as authored.

**The order.** The sun's brightness is the block's `illuminance`, then
the keyed `sun_illuminance` if a key carries it, then the horizon step,
last. Its colour is the block's `color`, then the keyed `sun_color` if a
key carries it; with neither, the light's own colour stands.

**The horizon step.** The sun's brightness is 0 while `U ≤ 0`, in both
forms. A writer who wants a soft dusk keys `sun_illuminance` down before
the sun sets. In the sketch's world, at hour 4 the keyed
`sun_illuminance` is 1333.3 and the sun is 25.7° below the horizon, so
the brightness is 0; at 17 it is 8000.

**One sun.** A reader that meets more than one light with a sun block it
can read drives the one with the lowest id and leaves the others as
authored. The keys `sun_illuminance` and `sun_color` apply to that sun.

**A sun block on an entity that is not a directional light** — one a
later `ModifyEntity` turned into a point light, or whose `light` it
removed — is skipped by a reader.

**A sun block inside a creation's part**, or in an instance's override
of one, is not read in this version. A sun block is read on an entity of
the world's own `entities` list, and a part in a creation's definition
is not one; an entity of that list is read like any other, whether or
not it carries `creation_id`. A reader does not read a sun block in a
part or an override, and does not take the copy it makes of that part
when it expands an instance as a sun: that copy is drawn as the plain
light the part's fields describe. An implementing authority does not
check a block inside a creation's part, or in an instance's override of
one: it neither refuses it, nor counts it under the cross-field rules,
nor warns about it.

**Two assumptions about lights.** How a light's `direction` relates to
its entity's rotation is a core question no page settles; what a
directional light of intensity 0 draws, the world page settles
("Conventions"). A claiming reader depends on
neither; only what a reader without the extension draws from the copies
does, and this page assumes:

- a directional light's `direction` is the world-space way its light
  travels when the entity is a root with no rotation, as the conformance
  worlds and the reference renderer already have it; so a writer SHOULD
  make the sun a root entity with no rotation, no behaviors and no shape
  or mesh, and under every rule that keeps `direction` as the beam that
  light draws the same beam at rest in every reader;
- a directional light of intensity 0 draws no light, so the copy of a
  sun below the horizon lights nothing. This follows from the world
  page ("Conventions"): a directional light's intensity is lux, and 0 is
  0. The reference renderer in this repository keeps it: it draws a
  directional light at its lux over its 10 000-lux unit with no floor,
  so there the copy of a sun below the horizon, `intensity` 0, adds no
  light.

## The at-rest copies

**The block wins.** A claiming reader evaluates the block and never
reads an at-rest copy. Where a copy and the block disagree — after a
core-only edit, a merge, or a writer that skipped the copies — the
block is what it draws. The copies serve only readers without the
extension.

A copy is *covered*, and so tied to the block, when:

| Copy | Covered when | Its value |
|---|---|---|
| `meta.time_of_day` | the environment has a `time_of_day` block | the hour at `t = 0`, `wrap(start_hour)` |
| `ambient_color`, `ambient_intensity`, `fog_color`, `fog_density` | a key carries the field | the keyed value at the start hour |
| `background_color` | a key carries it, or the sky or a key carries `horizon_color` | the value at the start hour |
| the sun light's `direction` and `intensity` | the light carries a sun block the reader can read | the beam and the brightness at `t = 0` |
| the sun light's `color` | that block carries `color`, or a key carries `sun_color` | the colour at `t = 0` |

A producer MUST write the covered copies with the block, as `ext-h3`
asks a producer to write both. `meta.time_of_day` keeps the meaning and
the scale the schema states; a producer that writes it keeps writing
it, and a `start_hour` of 24 has the copy 0.

The copies cannot be made always true. A merge commits no batch and
checks nothing, so two branches each consistent alone can merge into a
world whose light points away from what its block gives; an authority
that does not implement the extension and a producer that writes a
package file directly check nothing either. An implementing authority
warns ("Intake"); the block winning is the rule every reader keeps.

## Values a reader cannot read

A reader that is not an authority follows the must-ignore rule and never
runs on a value it cannot read, as the core does for a behavior with a
non-finite field:

- an unknown inner key is carried and skipped;
- a key list that is not strictly increasing, or holds a key with no
  `hour`, a non-finite number or an hour outside [0, 24), is skipped
  whole, and the block and
  core values stand;
- a key that carries `background_color` beside a `horizon_color` has
  that field skipped; `sun_illuminance` and `sun_color` with no sun
  block are skipped;
- a non-finite `start_hour` or `rate` reads as its default;
- a sun block without `illuminance`, a fixed form missing an angle, or a
  sun block on an entity without a directional light is skipped, and
  the light stays as authored; a fixed form that also carries the hour
  form's fields uses the fixed form;
- with two readable sun blocks, the lowest id drives.

## Viewers

A Viewer that does not claim the extension draws the core environment,
the authored lights and nothing else; with true copies that is the world
at its start hour.

A Viewer that claims it:

- **MUST** evaluate the hour, the sun and the keyed values at the `t` it
  uses for behaviors, and apply them: the sun light's direction,
  intensity and colour; the background, sky, ambient and fog values. A
  reader that implements the Viewer profile alone, and runs no
  behaviors, evaluates at `t = 0`.
- **MUST NOT** add a day model, a weather rule or a sun conversion of
  its own.

A reader that draws the world at rest claims the extension by evaluating
at `t = 0` and reading the light that carries the sun block.

This page promises no bit-exact direction or brightness, under
[`ext-strict-determinism`](strict-determinism.md) or otherwise: the
forms use `sin` and `cos`, which floating point does not round alike on
every platform, and near the horizon step that can decide whether a sun
is lit. At hour 6 on the equator `U` is 6.1e-17 in double and −4.4e-8 in
float32.

## Where the line falls with the neighbouring blocks

What a viewer draws, and the name of the tool choice that produced it,
is in this extension; text only a reader of text uses is in
[`ext-about`](about.md). The setting's "a fishing town on a northern
coast, late autumn" is `ext-about`; `latitude_deg` 60, `declination_deg`
−10, `start_hour` 17 are here, and the setting never sets the sun.
[`ext-provenance`](provenance.md)'s `biome` stays lineage; a sky must
not change when a tool strips it. `ext-h3`'s frame places the package on
the globe; this block's latitude is authored ("The latitude", above).
`meta`'s `style_ref`, `variation` and `tags` do not hold the preset
label.

## Intake

An authority that implements this extension reads the block strictly.
It MUST refuse a `SetEnvironment` or a `ModifyWorld` that leaves the
environment's block, and a `SpawnEntity` or a `ModifyEntity` that leaves
an entity's block, holding:

- a key this page does not name, at any level of either block;
- a required field missing: `start_hour`; a key's `hour`; a sun block's
  `illuminance`; `latitude_deg` in the hour form; either angle in the
  fixed form;
- a value of the wrong type; `start_hour` outside [0, 24]; a latitude, a
  declination or an altitude outside [−90, 90]; an illuminance below 0;
  a colour component outside [0, 1] or a colour not of four; a
  non-finite number;
- a fixed-form sun block that also carries `latitude_deg` or
  `declination_deg`;
- `keys` not strictly increasing by `hour`, or an `hour` outside
  [0, 24);
- a key carrying `background_color` while the sky or a key carries
  `horizon_color`.

It MUST also refuse a batch that leaves:

- `keys`, or an hour-form sun block, with no `time_of_day` block,
  whichever of the two the batch changed;
- more than one light with a sun block, whichever the batch changed;
- a sun block on an entity without a directional light, whichever of the
  block and the light the batch changed.

Each refusal carries a JSON pointer to the offending field and refuses
the whole batch. It commits a `start_hour` of 24, which reads as 0. A
sun block inside a creation's part, or in an instance's override of
one, is neither checked nor counted, and earns no warning ("The sun's
light").

**Warnings.** An implementing authority evaluates the world a batch
leaves and, where a covered copy differs from what the block gives at
`t = 0` by more than the tolerances under "Conformance", MUST commit the
batch and name each such copy in a warning on the receipt — the shape of
what every reference authority already does: commit, and warn about the
world the batch made. A key that carries `sun_illuminance` or
`sun_color` in a world with no sun block is not refused, since the sun
may come in a later batch, but earns a warning on the receipt.

An authority that does not implement the extension admits the
registered name and carries both blocks unchanged
([profiles](../profiles.md), "Extensions"), as the five references do
today.

## Conformance

The format makes no pixel promise: how a sky looks cannot be pinned.
What the extension's conformance asserts are derived numbers at a time
`t` — the hour, the sun's direction, brightness and colour, the sky, fog
and ambient values — as the `posed` cases assert poses. It needs:

- **An assertion kind**, say `environment_at`: at `time_s`, the hour, the
  sun's direction (by angle, as `posed` compares rotations), its
  illuminance and colour, and any sky, ambient or fog value, with
  tolerances of its own: the hour within 5e-5 h on the 24-hour circle —
  7.5e-4° of hour angle, under the direction's 1e-3° — which a float32
  evaluation stays within up to 120 day-hours from the start
  (|rate × t| ≤ 432 000) — the error grows with |rate × t|, so a case
  further out is one the generator has measured within the figure in
  float32; the direction within 1e-3°; an illuminance or
  `ambient_intensity` within a relative 1e-6 or an absolute 1e-3,
  whichever is larger, so an expected 0 has a floor; a density within
  1e-6; a colour component within 1e-4. Expected values are computed in
  double precision, and the tolerances are what a reader must meet.
- **A generator** that writes the outcome files from an evaluator
  written from these formulas, and **a runner** in each claiming
  reference.
- **A conformance world**, and **authoring cases** in
  `conformance/authoring/cases.json`, whose receipt warnings use the
  existing `warnings_contain`.

No case sits on a discontinuity: at the horizon step a case asserts the
direction alone, and the brightness on either side. The RFC lists the
cases ("Conformance"), the worked examples on this page among them.

The suite holds cases 1 to 10: the kind is `environment_at`, defined
with its tolerances and its `ops` in
[`conformance/README.md`](../../conformance/README.md); the worlds are
`conformance/atmosphere.json` (the sketch's world, its copies
unrounded), `conformance/atmosphere-day.json` and
`conformance/atmosphere-keys.json`, with the outcome files that pair
with them under `conformance/outcomes/`; the generator is
`conformance/outcomes/generate-atmosphere.mjs`, whose float32
measurement keeps the figures above (the hour's worst error over
|rate × t| ≤ 432 000 is 1.95e-5 h); the JS package is the runner. Case 11,
the round trip, is two cases in
[`conformance/authoring/cases.json`](../../conformance/authoring/cases.json)
that every reference's authoring runner runs: the environment's block
through a `SetEnvironment`, a `ModifyWorld` changing only
`time_of_day.rate`, that op's inverse and the fold, and the sun block
through two `ModifyEntity` ops, the second replacing the block whole,
and the inverse of the second; they use the suite's `manifest` and
`undo_last` predicates
([`conformance/authoring/README.md`](../../conformance/authoring/README.md)).
Case 12, the authority cases, is
[`conformance/authoring/ext-atmosphere.json`](../../conformance/authoring/ext-atmosphere.json),
in the same format over a base of its own (the sketch's world with a
point light and a second directional light), run only by an authority
that implements the extension: each refusal named under "Intake" that
the RFC lists, with its pointer, and the commits of a `start_hour` of
24, a changed `start_hour` with a warning naming each untrue copy, sun
keys with no sun block with theirs, and a fixed-form sun with untrue
copies in a world whose environment carries no block, whose copies are
still named. The JS package's authority
runs it (`js/test/authoring-outcomes.test.mjs`).

A case for renderers — a directional light of intensity 0 draws no
light — is recorded with the RFC for the lights question; it is not a
rule of this page and not a condition for the extension to become
experimental.

## Reference implementations

The JS package's `openworldformat/atmosphere` evaluates the block:
`environmentAt` gives the hour, the sun and the keyed values at a time
`t`, and passes the conformance outcomes of cases 1 to 10
(`js/test/atmosphere-outcomes.test.mjs`). The JS package's `ingest` is
an implementing authority: it reads the block strictly as "Intake"
says, on the block each `SetEnvironment`, `ModifyWorld` carrying
`environment`, `SpawnEntity` and `ModifyEntity` carrying the key
commits, refuses the three cross-field rules on what the batch changed,
and warns on the receipt about each untrue or absent covered copy of
the driven sun and the environment, and about sun keys with no sun
block (`js/test/atmosphere-authority.test.mjs`, and case 12). The
Rust, Python, Swift and Kotlin references admit the name in strict
mode and carry both blocks through the fold untouched; none of them
reads the block strictly or warns about a copy.

## The path to core

The block is proposed for core, by its own RFC with the costs that
moving it would carry, once a second producer writes it and a second
viewer draws it. If it moves, this extension's registered versions keep
their page and cases permanently ([versioning](../versioning.md), rule
5), and the extension stays the home of anything the move leaves out.

## What is not here

- How a sky, a cloud, rain or snow looks; any pixel promise.
- A physical sky model; a sky texture or environment map, which would be
  an asset reference and its own RFC.
- A moon, stars, more than one sun, and a declination that changes with
  a date: seasons and calendars.
- A sun inside a creation, which a later version may add.
- Anything else reading the hour: no trigger event, no behavior, and no
  other light — a lamp that comes on at dusk — follows it. Those need a
  core way to read the hour and are their own RFC.
- **Clouds and weather.** They are for a version 0.2, which enters when
  a producer writes clouds or weather. The RFC records a shape for it
  (its decisions 25 to 29: a cloud cover, weather kinds and intensity,
  weather kept apart from the ambience sound, weather over time and its
  look under strict determinism); none of it is decided, and none of it
  is a rule of this version. Lightning, thunder, hail and weather drawn
  at random are not here either; wind as a force is
  [`ext-physics`](physics.md)'s.
- Local fog volumes, and weather that differs by place.
- The core questions this extension inherits and does not settle: what
  `fog_density` means as a falloff, how a light's `direction` relates to
  its entity's rotation, and what a directional light of intensity 0
  draws.
- A deprecation of `meta.time_of_day`, which would be a versioning-policy
  question.
