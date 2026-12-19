# RFC: Environment state — sky, sun, time of day, clouds and weather

**Status:** proposed (2026-12-05), its decisions taken on 2026-12-05;
entered the registry as the proposed extension `ext-atmosphere`,
version 0.1. The normative text is
[`spec/extensions/atmosphere.md`](../extensions/atmosphere.md); this
note states the problem, the alternatives and the cost, per
[CONTRIBUTING](../../CONTRIBUTING.md). The maintainer decided the 24
points of version 0.1 under "The decisions" on 2026-12-05, each as
recommended, and recorded the five for version 0.2 (decisions 25 to 29)
as the shape to take when 0.2 enters, not as decided. Every choice is
numbered, with its options and why, and what the decision turns down;
the alternatives and their costs stay below as the record. Statements
that follow from the format or from a decision are kept apart, under
"What follows". The first stage of the landing condition below is done:
the extension is in the registry as proposed, version 0.1, with its
page and its schema, and the five references admit the name and carry
both blocks. No reference evaluates the block yet; the second stage —
a reference evaluator, an implementing authority for the authoring
cases, the conformance machinery and cases 1 to 12 — makes it
experimental, and case 13 waits on the lights question (decision 24).

## The problem

A world can say what its scene holds, but little about the conditions
it sits in. The reference producers — the LocalGPT apps, in
CONTRIBUTING's words — set a sky preset, sun angles, an ambient light,
a fog, an hour and a two-colour sky, and one of them draws falling snow
as particles. Of that, a save keeps a background colour, an ambient
light, a fog and one hour, and no reader gives the hour a meaning. A
viewer that opens the world later draws it under an unstated sky at an
unstated hour, and a tool that opens it cannot read back what its author
chose. Clouds, rain to see, and an hour that moves are set by no
producer today; this RFC proposes their form so that the first one to
want them has one, and says which parts it would hold back until then
(decision 2).

Three of the producers' apps appear below: **Gen**, the world builder;
**Previs**, which stages the scenes of a screenplay as packages; and
**Verse**, which builds a world to a piece of music.

### What the format holds today

- **The environment.** `EnvironmentDef` holds `background_color`
  ("Background/sky color", sRGB RGBA), `ambient_color`,
  `ambient_intensity`, `fog_color`, `fog_density`, and an `extra` map for
  `ext-*` keys; the schema notes that the physics extension's gravity
  lives there, and [`ext-h3`](../extensions/h3.md) puts its frame there.
  There is no sky model, sun, cloud, weather or time field.
  `SetEnvironment` replaces the block, and a world may have none.
- **Fog has no stated falloff.** The schema calls `fog_density`
  "Exponential fog density (0.0 = no fog)". No spec page gives a formula
  — [the world document](../world.md) says only "Environment
  (background, ambient, fog)" — and readers draw one density very
  differently: the reference renderer in this repository draws a linear
  fog that ends at 100 / density, so a density of 0.012 fogs 1.2 % at
  100 m there and 70 % under an exponential reading. This RFC keys and
  asserts the number and inherits the question of its meaning.
- **`meta.time_of_day`.** The schema says "Time of day (0.0-24.0, for
  lighting presets)", a float that admits 24.0. No page in `spec/` gives
  it a meaning, no reference renderer reads it, every strict authority
  admits it, and the Rust `WorldMeta` carries it as a typed field.
  Previs writes it in hours on every staged scene — 12 for day, 0 for
  night, 19.5 for dusk, 6 for dawn, 12 when the heading names no time.
  Gen leaves it empty and keeps a time of day of its own on a 0-to-1
  scale that it does not export.
- **The sun.** Lights are entities. A `LightDef` is directional, point
  or spot, with `color`, `intensity` (lux for directional) and a
  `direction` ("Direction vector for directional/spot lights"). A sun
  today is an authored directional light that never moves. How a
  light's `direction` relates to its entity's rotation is undefined;
  [the motion-behaviors RFC](motion-behaviors.md) ("Lights") leaves it
  "to a separate question about lights", which no RFC has opened yet.
- **Weather as sound.** The manifest's `ambience` holds layers of
  procedural sound — `Wind { speed, gustiness }`, `Rain { intensity }`
  (default 0.5) and others, each with a `volume` — that `SetAmbience`
  replaces whole. Rain to hear exists; rain to see does not.
- **Labels on `meta`.** `meta.style_ref` ("Style name from memory (if
  applied)") names a style a producer applied; `meta.variation`
  ("Variation axis and value (e.g., ("lighting", "sunset"))") names one
  axis and value of a set of variants; `meta.tags` are free-form gallery
  tags. Each can say "sunset"; none says which values it set.
- **The setting.** [The descriptions-and-setting
  RFC](descriptions-and-setting.md), merged with its decisions taken on
  2026-12-04, puts free-text prose about a world — era, region, genre,
  tone, naming, notes — in `ext-about` on `meta`. Prose describes; it is
  not drawn.
- **`ext-provenance`'s `biome`.** "A procedural generation hint
  specifying the environmental type": a category in the lineage block,
  not a value a viewer can draw. The provenance page's scrub rule names
  `prompt` only, but a tool that strips the lineage block takes `biome`
  with it.
- **`ext-h3`'s frame.** The environment may carry a cell whose frame is
  the package's local frame: "+X pointing east, +Y up along the
  sphere's normal, +Z south — a right-handed, Y-up frame". So the
  format already names a compass, and a package with a frame already
  has a latitude, the cell centre's.

### What the producers set and cannot save

**Gen's sky tool** ("Configure sky, sun direction, ambient light, and
fog") takes these parameters, all optional:

| Parameter | Type | Default | Its description |
|---|---|---|---|
| `preset` | one of `day`, `sunset`, `night`, `overcast`, `custom` | `day` | Sky preset; an unknown name reads as `day` |
| `sun_altitude` | number | the preset's | Sun angle above horizon (0-90 degrees) |
| `sun_azimuth` | number | the preset's | Sun compass direction (0=north) |
| `sun_intensity` | number | the preset's | Sun brightness multiplier |
| `ambient_color` | hex string | the preset's | Ambient light color |
| `ambient_intensity` | number | the preset's | Ambient light brightness |
| `fog_enabled` | boolean | `false` | Enable distance fog |
| `fog_color` | hex string | `#c8d0d8` | Fog color |
| `fog_start` | number | 50 | Fog start distance |
| `fog_end` | number | 200 | Fog end distance |

A preset is a bundle of sun and ambient values, which the five sun and
ambient parameters override when given:

| Preset | Sun altitude | Sun azimuth | Sun intensity | Ambient colour | Ambient intensity |
|---|---|---|---|---|---|
| `day` | 60 | 180 | 1.0 | 0.53, 0.81, 0.92 | 0.3 |
| `sunset` | 5 | 270 | 0.8 | 1.0, 0.6, 0.3 | 0.4 |
| `night` | −10 | 0 | 0.1 | 0.1, 0.1, 0.2 | 0.05 |
| `overcast` | 45 | 180 | 0.3 | 0.7, 0.7, 0.7 | 0.5 |
| `custom` | 45 | 180 | 1.0 | 1.0, 1.0, 1.0 | 0.3 |

The tool lights the scene with a directional light at `sun_intensity ×
10000` lux, sets the ambient brightness to `ambient_intensity × 1000`,
and draws linear fog between `fog_start` and `fog_end`. A preset's
table also holds fog values, but the four fog parameters always replace
them, so no call applies a preset's own fog. A save keeps the ambient
colour and brightness the tool set, because it reads the live ambient
light; it keeps neither the sun, its direction or intensity, nor the
preset's name, nor the fog.

**Previs**, for an exterior or mixed scene, picks a sky colour, an
ambient brightness, and a sun colour, brightness and position by the
heading's time of day, and writes the sky colour to the background and
the sun as an ordinary light; an interior scene gets a fixed background,
ambient and ceiling light whatever the hour.

**Verse** holds a sky of two colours, an upper and a lower stop, and
exports only the lower one, as `background_color`. It holds drifting
particles, snow among them, and says of its export that particles are
"Not exported yet".

No producer sets clouds, rain to see, or an hour that moves.

## The rules this RFC keeps

- **Time.** Each behavior "is a function of folded time" ([the world
  document](../world.md), "Behavior and triggers"), and the proposed
  text under "The motion behaviors" requires a closed form of `t`, "the
  seconds of folded time since load", independent of the frames before.
  The maintainer chose the same rule for a character's walk
  ([`ext-npc`](ext-npc.md), decision 1). An hour that moves follows it:
  a closed-form function of `t`, never wall-clock time, never stepped
  per frame, never drawn from an unseeded random source. Only the
  authored start and rate are stored; storing the current hour would
  make every frame an edit, and every edit is a log entry.
- **Naming.** "Clock" is the session's transport clock, a log entry
  kind ([the session log](../session.md)). The new thing is not called a
  clock (decision 8).
- **Conformance.** The format makes no pixel promise ([the session
  log](../session.md), "Replay and determinism"). How a sky, a cloud or
  a raindrop looks cannot be pinned. What can be asserted are derived
  numbers at a time `t` — the hour, the sun's direction, brightness and
  colour, the sky, fog and ambient values — as the `posed` cases assert
  poses.
- **Format authority is upstream.** A viewer draws what the fold and
  this extension's formulas give. Where a rule could be left for a
  viewer to invent, this RFC writes it ("What follows").

**Terms.** A reader *claims* the extension when it implements this
page's evaluation and says so, as a reference does in the registry's
`implementations`; an *implementing authority* is an authoring authority
that claims it. *The `time_of_day` block* is the object in the
environment's `ext-atmosphere`; `meta.time_of_day` is the core number.
`U` is the upward component of the direction toward the sun, so the sun
is above the horizon while `U > 0`. The *at-rest copies* are the core
values that hold what the block gives at `t = 0`, so that a reader
without the extension draws the world at its start hour (decision 5).

## A sketch of the decided form

For orientation only; every field is argued under "The decisions", and
printed vectors are rounded to four places. On the environment:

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
ambient and fog values, `background_color` and `meta.time_of_day` are
the at-rest copies: a reader without the extension draws the world at
17:00, at rest; a reader with it draws the same frame at load and the
day running from there.

## The decisions

### The six that shape it

**1. Core fields, or an extension key in `environment.extra`?**

- (a) **Core fields** on `EnvironmentDef`. The Viewer profile, required
  of everyone, includes "environment" ([profiles](../profiles.md)), so
  every Viewer must draw them, with conformance worlds in the same pull
  request (CONTRIBUTING, rule 2). Cost: the generated schema, its four
  package copies and LocalGPT's schema snapshot; the Rust
  `EnvironmentDef` with its hand-written serde; the typed Kotlin and
  Swift environments' known-key sets; the strict environment key lists
  of JS, Python, Swift and Kotlin (Rust has none: its strict read
  refuses what the typed parse drops, and `EnvironmentDef` drops
  nothing); a schema version decision under
  [versioning](../versioning.md) rule 1; a Rust crate minor bump. The
  fold loses nothing — all five carry unknown environment keys whole —
  but an older JS, Python, Swift or Kotlin strict authority refuses the
  new keys while the Rust one commits them, and an older Viewer draws a
  different world than a newer one with no signal in the package.
- (b) **An extension key** in `environment.extra`, the gravity and
  `ext-h3` precedent. No change to `world.schema.json`, to a type or to
  a fold: every reference already folds and carries it. The package
  declares it in `package.json`'s `extensions`, which a reader without
  it can warn on. Cost: under "The cost".
- (c) **(b), with a stated condition for proposing a move to core.**

Both homes share one cost: the environment is one whole value in every
committed op ("The committed op carries the merged whole value", [the
session log](../session.md), "Authoring"), so two authors who change
different parts of it on two branches undo each other on a merge — a
branch that changes only the rate carries the base's keys and gravity
back over the other branch's. That is the core's behaviour today for
five scalars; this RFC grows the value, which is a reason to keep the
block small (decision 2) and to put the sun's part on its light, where
patches are per entity (decision 3).

**Decided (2026-12-05): (c),** with the condition worded as one for
proposing, not a promised move: "the block is proposed for core, by its
own RFC with the costs under 1(a), once a second producer writes it and
a second viewer draws it". CONTRIBUTING's rule — "add things when a
second app needs them" — is about use, and a core environment field
binds every Viewer, so a second reader matters as much as a second
writer. If it moves, the extension's registered versions keep their page
and cases permanently (versioning rule 5), and the extension stays the
home of anything the move leaves out. **Not** (a), for the Viewer
obligation and the schema cost before anyone reads the fields; **not**
(b) without a condition, which leaves no stated end.

**2. What does the first version hold, and in how many extensions?**
"Version" is the extension's own, which the page and the registry carry.

- (a) **One extension holding everything at 0.1**: sky, time of day,
  sun, keys, clouds, weather. Cost: under [profiles](../profiles.md) an
  extension leaves experimental when two implementers sign off and "a
  producer ships a package using it"; a producer that ships a preset
  label and a fixed sun graduates a block whose clouds and weather
  nothing asserts and nobody exercised, and versioning rule 5 keeps
  every registered version's page and cases permanently.
- (b) **One extension, staged by version.** 0.1 holds the sky (label
  and two colours), the time of day, the sun and the keys. 0.2 adds
  clouds and weather — look, asserted by one number each — when a
  producer writes them. Cost: two rounds of page, registry and validator
  work; 0.2's shape is recorded below (decisions 25 to 29) but decided
  only when it enters.
- (c) **Two extensions**, the assertable day and sun apart from the
  look-only clouds and weather. Cost: two names, two pages, two
  validators; a weather that dims with the hour reads keys from the
  other extension.
- (d) **(b), with the moving day and the keys held back too.** 0.1
  holds only the label, the colours, the start hour and a fixed sun —
  what a producer sets today, exactly. It defers decisions 9, 11, 13,
  14, 20 and 21, the hour form of 12, the rate in 10, and the keyed
  parts of 5 and 6.

Applying "a producer sets it today" evenly: the label, the fixed sun,
the start hour (Previs's) and the two sky colours (Verse's) pass;
Previs's hour-picked values are one hour's values, which need no key;
snow (Verse) has a holder but is look only; clouds, rain to see and a
moving hour have no holder.

**Decided (2026-12-05): (b), version 0.1 without clouds and weather.**
The moving day (`rate`) and the keys have no writer and are proposed
anyway: an hour that moves is the one thing here an author cannot
approximate with an edit, its closed form costs a reader one formula,
and without keys a moving day changes nothing but the sun's direction.
Like (a), (b) can graduate parts a shipped package does not use; unlike
clouds and weather, those parts are asserted by conformance cases, so
their implementations are exercised. **Not** (a), for graduating parts
nothing asserts; **not** (c), for splitting one block's reads across two
names; **not** (d), the rule applied strictly, which defers the moving
day and the keys that conformance asserts.

**3. Where does the sun's block live?**

- (a) **On the environment, naming the light**: `sun.light` holds the
  entity id of a directional light. Cost: an entity reference from the
  environment, which the format has no place for — `schema/entity-refs.json`
  holds three scopes (an entity, the avatar, a creation), the generator
  reads an extension schema's `EntityBlock` only, and the session log's
  merge table has no `SetEnvironment` row. So: a fourth scope in the
  generator, the regenerated list and its five embedded copies, bind,
  rewrite and validate walks over `SetEnvironment.env` and
  `ModifyWorld.patch.environment` in five references, a merge-table row,
  a clause in the world document's scope sentence, and merge cases; a
  dangling id after a `DeleteEntity`; and a check on the light that a
  later `ModifyEntity` on the light can break.
- (b) **On the light entity itself**: the directional light carries
  `"ext-atmosphere": {"sun": {…}}`; the sky, the `time_of_day` block and
  the keys stay on the environment. An extension already rides on
  entities and the environment at once (`ext-h3`). No reference, so no
  new scope, merge row or dangling id; the at-rest `direction` and
  `intensity` sit beside the block that derives them, and one
  `ModifyEntity` changes both. Cost: the extension is in two places,
  which patch differently — a `ModifyEntity` that carries the entity's
  `ext-atmosphere` key replaces that block whole, as `ext-npc`'s page
  says of its own, while the environment's block merges key by key as a
  JSON Merge Patch; and two lights could each carry a sun block
  (decision 16).
- (c) **An implicit light** the viewer adds. Cost: a light that is not
  an entity, which the Viewer profile's "punctual lights" do not
  describe; a reader without the extension draws no sun.

**Decided (2026-12-05): (b).** It costs the least, keeps the sun's
patches per entity (decision 1's merge cost), and a reader without the
extension draws the light as authored. **Not** (a), for a new reference
scope and its machinery in five references; **not** (c), for a light
outside the entity model.

**4. What happens to `meta.time_of_day`?** A writer exists (Previs, in
hours), every reference carries the field, and the versioning page has
no deprecation, promised removal or migration step — only "nothing is
deprecated out from under content" and, under rule 2, "When meaning
changes, bump".

- (a) **The field is the start hour, read by the extension when the
  `time_of_day` block holds no `start_hour`.** Cost: two places a start
  can come from, and a rule on which wins when both are written.
- (b) **An undefined hint, untouched.** Cost: a field one producer
  writes in hours and no reader reads, beside a block that holds the
  same hour; a reader without the extension never learns the hour.
- (c) **One home, the core field**: `meta.time_of_day` is the hour at
  `t = 0`; the block holds only `rate`. Cost: a day needs two blocks and
  two edits, and the extension reads a core field.
- (d) **An at-rest copy**: a claiming reader evaluates
  `time_of_day.start_hour`; `meta.time_of_day` is its copy, on the terms
  of decision 5. The field keeps the meaning and scale the schema
  states, Previs keeps writing what it writes, and nothing is
  deprecated.

Every option that keeps the hour on `meta` in any form shares one cost:
`ModifyWorld` commits `meta` whole, so an edit to the hour carries the
world's name and description with it, and decision 1's merge cost
reaches `meta` — a branch that moves the start hour undoes another
branch's edit to the description.

**Decided (2026-12-05): (d).** It needs nothing the versioning page does
not already provide and treats the hour like every other at-rest value.
**Not** (a), for a second home that only sometimes counts; **not** (b),
which leaves the one written hour unread; **not** (c), for splitting one
day across two blocks. Whether the format should ever deprecate a core
field is a question for the versioning policy, not for this extension,
and this RFC does not propose it.

**5. What keeps the at-rest copies true?** One rule holds whatever is
chosen here: **the block wins** — a claiming reader evaluates the block
and never reads a copy ("What follows"). The copies serve only readers
without the extension. A copy is *covered*, and so tied to the block,
when:

- `meta.time_of_day`: the environment has a `time_of_day` block; the
  copy is the hour at `t = 0`, `wrap(start_hour)`;
- `ambient_color`, `ambient_intensity`, `fog_color`, `fog_density`: a
  key carries the field; the copy is the keyed value at the start hour;
- `background_color`: a key carries it, or the sky or a key carries
  `horizon_color` (decision 19); the copy is the value at the start hour;
- the sun light's `direction` and `intensity`: the light carries a sun
  block the reader can read; its `color`: that block carries `color`, or
  a key carries `sun_color`.

The copies cannot be made always true. A merge commits no batch and
checks nothing: two branches each consistent alone — one moves the
sun's latitude from 30 to 60, the other the start hour from 17 to 9,
each with its copies — merge into a world whose light points 21.09°
from what its block gives. An authority that does not implement the
extension, and a producer that writes a package file directly, check
nothing either. So the choice is what a producer and an implementing
authority owe, not whether the copies hold.

- (a) **A producer's duty, and a warning.** A producer MUST write the
  covered copies with the block, as `ext-h3` says "A producer MUST write
  both". An implementing authority evaluates the world a batch leaves
  and, where a covered copy differs from what the block gives at `t = 0`
  by more than the `environment_at` tolerances, commits the batch and
  names each such copy in a warning on the receipt — the shape of what
  every reference authority already does: commit, and warn about the
  world the batch made. Cost: the evaluator runs in every implementing
  authority; an author who knows only the core is told, not stopped, and
  a reader without the extension then draws a value a claiming reader
  does not.
- (b) **A duty per batch, on the world it leaves.** An implementing
  authority does not commit a batch that leaves a covered copy different
  from what the block gives. What it does instead is a further choice:
  (b1) refuse with a JSON pointer; (b2) drop what covers the copy — the
  key, the `horizon_color`, the sun block — so the author's core value
  stands, stated on the receipt, `ext-h3`'s other way out; (b3) repair
  by adding ops that re-derive the copies, stated on the receipt. Cost:
  it would be the first such duty any reference keeps — the `ext-h3`
  page states one, and no reference authority implements it yet; the
  copies sit on three objects, so (b3) adds to an author's one
  `SetEnvironment` a `ModifyEntity` on the light and a `ModifyWorld` on
  `meta` that the author did not send, each carrying its whole value,
  and the session log's "Authoring" describes binding and merging the
  ops sent, not adding ops; under (b1) an author who knows only the core
  cannot edit the ambient light, the fog, the background, the sun or the
  hour of any world whose block covers them; under (b2) that author's
  edit silently switches a key or a sun off for every claiming reader;
  and the copies are still untrue after a merge.
- (c) **No copies.** The core values are written as an author likes and
  nothing ties them to the block. Cost: a reader without the extension
  draws whatever the core holds, with no promise that it is the world at
  its start hour; decision 4(d) has nothing to stand on.

Under (a) a case asserts the warning with the existing
`warnings_contain` predicate of `conformance/authoring/cases.json`; only
(b3) needs a form the authoring cases lack, a committed value within a
tolerance, since a re-derived `direction` comes through `sin` and `cos`
and the `world` and `ops` predicates are `equals` and `absent` only.

**Decided (2026-12-05): (a).** The block winning is the rule every
reader can keep; the copies are a courtesy to readers without the
extension, and (a) costs authors nothing while telling them when the
courtesy lapses. **Not** (b), whose added ops or refusals buy a
guarantee a merge breaks anyway; **not** (c), which gives a reader
without the extension no picture to rely on.

**6. Where does the sun's brightness and colour live?** A day that
starts at night shows why: under the horizon step (decision 15) the
light's at-rest `intensity` is 0. If the light's own `intensity` were
also the sun's daytime brightness, the sun would never shine.

- (a) **The light's `intensity` and `color`**, with the block deriving
  only the direction. Cost: the contradiction above; or, if a writer
  keeps the daytime brightness on the light, a reader without the
  extension lights a night world from below.
- (b) **A brightness in the sun block**: `illuminance` (lux, required)
  and an optional `color` (sRGB RGBA). The keys `sun_illuminance` and
  `sun_color` replace them by hour. The light's own `intensity` and
  `color` are only copies. The order: the block's value, then the keyed
  value if a key carries it, then the horizon step last.
- (c) **(a), and a `sun_illuminance` key required** whenever the hour
  form is used. Cost: a key list for a world that only wants a sun that
  rises and sets.

**Decided (2026-12-05): (b).** One home for the sun's brightness, which
the step and the keys act on. The colour is applied as the brightness
is: Previs varies the sun's colour with the hour. **Not** (a), for the
contradiction; **not** (c), for a key list as a workaround.

### The smaller ones

Each with its alternative turned down after "Not".

7. **The extension's name.** Options: `ext-atmosphere`, `ext-sky`,
   `ext-weather`, `ext-daylight`, `ext-environment`. **Decided
   (2026-12-05): `ext-atmosphere`** — the sky, the sunlight through it
   and, from 0.2, its clouds and weather are all the atmosphere. Its
   cost: in English the word also means mood, and `ext-about` holds
   `tone`; the descriptions RFC turned down `ext-setting` for a second
   sense of that kind. Not `ext-sky`, which misnames the sun's block on
   a light; not `ext-weather` or `ext-daylight`, which each name one
   part; not `ext-environment`, which repeats the key it sits in.

8. **The word for the time of day.** Options: `time_of_day`, `day`,
   `daylight`, `diurnal`. "Clock" is taken by the transport clock, and
   "time" alone is folded time `t`. **Decided (2026-12-05): the
   `time_of_day` block, whose value at `t` is "the hour"** — the term
   the schema, the producers and the question all use, and the name of
   the `meta` field that holds its copy. Its cost: the bare word names a
   number on `meta` and an object in the block, so prose and refusals
   must say which ("keys with no `time_of_day` block" reads wrong in a
   world whose `meta.time_of_day` is 17 unless it says "block"). Not
   `day`, which is also Gen's default preset (`"preset": "night"` beside
   a `day` block); not `daylight`, wrong at night; not `diurnal`,
   jargon.

9. **The rate's form.** Options: (a) `rate`, hours of the day per hour
   of folded time — 0 stands still, 1 is real time, 60 is a 24-minute
   day, negative runs backwards; (b) `day_length_s`, the seconds a full
   day takes. **Decided (2026-12-05): (a).** It writes a still day as 0
   (in (b) it is infinity) and a backward day as a sign, as
   `path_follow` runs a negative speed. Not (b), which needs a second
   field to stand still.

10. **The start hour's range and the defaults.** The schema admits
    `meta.time_of_day` 24.0. Options for `start_hour`: (a) [0, 24); (b)
    [0, 24], 24 reading as 0. **Decided (2026-12-05): (b)**, so every
    value the core field admits is also a valid start. Its cost:
    midnight has two spellings; the copy is the hour at `t = 0`, so a
    `start_hour` of 24 has the copy 0. No producer writes 24 (Previs
    writes 12, 0, 19.5, 6), so the reason is consistency, not a writer.
    Writers MUST write `start_hour`; absent reads as 12. `rate` absent
    reads as 0. An absent `time_of_day` block reads as start 12, rate 0.
    Not (a), which refuses a start the core field admits. The default 12
    is a choice without evidence beyond Previs's reading of a heading
    with no time as 12.

11. **An edit to the day, and a save in mid-day.** An edit to `rate` or
    `start_hour` re-bases the whole day for every reader at once: start
    6, rate 60 gives hour 16 at `t = 600`; setting the rate to 0 then
    gives hour 6, and to 30 gives hour 11. To stop the day where an
    author sees it, the edit writes the hour reached as `start_hour` and
    0 as `rate` together — and the hour reached depends on that author's
    `t`. Options: (a) the start is authored and a save never moves it;
    every load begins at `start_hour`; (b) a producer MAY write the hour
    it had reached as the new `start_hour` on save, with the copies, as
    `ext-npc` writes `phase` on save (its decision 14, "kept, so a save
    resumes mid-round"). **Decided (2026-12-05): (b),** following
    `ext-npc`. Not (a), which costs every saved world a jump back to its
    start hour on load.

12. **The sun's direction forms.** Options: (a) fixed angles,
    `altitude_deg` and `azimuth_deg`; (b) the hour form, the standard
    solar position from `latitude_deg` and `declination_deg`; (c)
    altitude and azimuth keyed by hour; (d) one tilted arc — a sunrise
    azimuth and a noon altitude. **Decided (2026-12-05): (a) and (b), a
    block using exactly one** (the fields, under "What follows"). (a) is
    what Gen sets; (b) is what a moving day needs, a published closed
    form with two inputs. Not (c), because angles interpolate badly
    across the azimuth wrap and the zenith; not (d), a simplification of
    (b) with no evidence for its choice of curve.

13. **Latitude beside an `ext-h3` frame.** Options: (a) `latitude_deg`
    is authored and never read from `ext-h3`; (b) as (a), and a writer
    whose package declares a frame SHOULD write the frame cell's
    latitude; (c) absent, it defaults to the frame's latitude. **Decided
    (2026-12-05): (b).** An invented world placed on the grid keeps its
    own sun, and no reader of this extension needs an H3 library, which
    no reference embeds. Not (c), which makes a reader of this extension
    compute a cell centre.

14. **The latitude and declination defaults.** Options for the latitude:
    0 (the equator), or 30, at which the hour form at noon with
    declination 0 gives altitude 60 and azimuth 180 — Gen's `day`
    preset. **Decided (2026-12-05): writers MUST write `latitude_deg`,
    and absent reads as 0**, as `ext-npc` asks for its seed (decision
    13); `declination_deg` absent reads as 0, an equinox. Not 30 as a
    default, which bakes one tool's preset into the format.

15. **Below the horizon.** Options: (a) the light shines from below, as
    the formula says; (b) the sun's brightness is 0 while `U ≤ 0`, a
    step at the horizon; (c) a ramp across a twilight band whose width
    would be an invented number. **Decided (2026-12-05): (b),** in both
    forms, applied last (decision 6). A sun lighting things from under
    the ground is wrong in every reader, and a writer who wants a soft
    dusk keys `sun_illuminance` down before the sun sets. Not (a); not
    (c), for the invented band.

16. **More than one light with a sun block.** Options: (a) every such
    light follows its own block; (b) an implementing authority refuses a
    batch that leaves two, whichever it changed, and a reader that meets
    two drives the one with the lowest id among the sun blocks it can
    read and leaves the others as authored; (c) the lowest id always,
    with no refusal. **Decided (2026-12-05): (b).** The keys
    `sun_illuminance` and `sun_color` apply to "the sun", which must be
    one; a moon or a second sun is not in this version. Two branches
    that each add a sun can still merge into two, which the reader rule
    settles. Not (a), for keys with two targets; not (c), for a silent
    pick an author cannot see.

17. **A sun block on an entity that is not a directional light.** It can
    arrive by a later edit: a `ModifyEntity` that turns the light into a
    point light or removes its `light`. Options: (a) the block still
    drives whatever light is there; (b) a reader skips a sun block on an
    entity without a directional light, and an implementing authority
    refuses a batch that leaves one, whichever of the block and the
    light the batch changed — `ext-npc`'s wording for its own
    cross-field check. **Decided (2026-12-05): (b).** Not (a), which
    would aim a point light that has no beam.

18. **The sky preset label.** Options: (a) a preset name only, with a
    format table of what each name means — the format would own a table
    of looks, and Gen's presets bundle values in its own units; (b)
    values only — a tool cannot show "sunset" in its picker again; (c)
    both, `sky.preset` a free string beside the values. **Decided
    (2026-12-05): (c), with two rules:** a reader MUST NOT derive any
    value from the label (a tool that knows the name does not re-apply
    its bundle on open); a writer that changes a value its preset set
    SHOULD remove the label or write `custom`. It sits here rather than
    on `meta` because it names the tool choice that produced these
    values and travels with them: `style_ref` names a style for the
    whole world, `variation` one axis of a set of variants, and `tags`
    are a bag of words. Not (a), for a table of looks; not (b), for a
    lost round trip.

19. **The sky's colours.** Options: (i) only `background_color`; (ii) a
    gradient, `sky.zenith_color` and `sky.horizon_color`, both optional
    and keyable; (iii) physical parameters (turbidity — haze — and
    scattering). **Decided (2026-12-05): (ii), with one rule for the
    background.** Where the sky or a key carries `horizon_color`,
    `background_color` is only its copy: a key that carries
    `background_color` is refused by an implementing authority and
    skipped by a reader, and a claiming viewer that fills the sky with
    one colour uses `horizon_color`. With no `horizon_color`,
    `background_color` is keyed as written and stands for the horizon
    stop. A gradient viewer reads an absent horizon stop as the
    background and an absent zenith stop as the horizon stop (a flat
    sky). Verse holds exactly these two stops and exports one; they are
    colours, as assertable as `background_color`. Not (i), which loses
    Verse's upper stop; not (iii), a model whose parameters are not
    values conformance can hold a viewer to.

20. **Fog, ambient and sky over the day.** Options: (a) authored per
    state only — noon fog at midnight; (b) derived by a format formula
    from the sun's altitude — a curve with no evidence for any one; (c)
    keyed by hour: `keys`, a list of `{hour, …}` entries, each carrying
    any of `background_color` (decision 19), `zenith_color`,
    `horizon_color`, `ambient_color`, `ambient_intensity`, `fog_color`,
    `fog_density`, `sun_illuminance` and `sun_color`, interpolated per
    field. **Decided (2026-12-05): (c).** It invents no curve and
    asserts plainly; a producer that, like Previs, picks values by hour
    writes them as keys once its day moves. Not (a) or (b), for the
    reasons given.

21. **The space colours interpolate in.** Options: (a) the stored
    sRGB-encoded numbers; (b) linear light. **Decided (2026-12-05):
    (a).** Conformance compares the stored numbers without a transfer
    function, and the difference across a key span is look the format
    does not promise. Not (b), which would make every runner implement
    the sRGB curve to check a number.

22. **Who validates the block.** Options: (i) every reference: five
    validators, and in Rust a strict environment path that does not
    exist today; (ii) an implementing authority reads the block
    strictly, and one that does not admits the registered name and
    carries the block unchanged — `ext-npc`'s intake rule. **Decided
    (2026-12-05): (ii).** The checks need the evaluator (decision 5) and
    cross-field state (decisions 16, 17), which is implementing work,
    not a list entry. Not (i), for five validators ahead of five
    evaluators.

23. **What a strict check refuses inside the block.** Options: (a) carry
    only; (b) refuse an unknown key at any level, a required field
    missing and a value of the wrong type or out of range, with a JSON
    pointer; (c) keep unknown inner keys with a warning. **Decided
    (2026-12-05): (b).** The refusals: a required field missing
    (`start_hour`; a sun block's `illuminance`; `latitude_deg` in the
    hour form; both angles in the fixed form); `start_hour` outside [0,
    24]; a latitude, a declination or an altitude outside [−90, 90]; an
    illuminance below 0; a colour component outside [0, 1] or a colour
    not of four; a non-finite number; a fixed-form sun block that also
    carries `latitude_deg` or `declination_deg`; `keys` not strictly
    increasing by `hour`, or an `hour` outside [0, 24); a key carrying
    `background_color` beside a `horizon_color` (decision 19); and, each
    whichever of the two the batch changed, `keys` or an hour-form sun
    with no `time_of_day` block, and decisions 16 and 17's checks. A key
    that carries `sun_illuminance` or `sun_color` in a world with no sun
    block is not refused — the sun may come in a later batch — but earns
    a warning on the receipt. `ext-cinematography`'s track check is the
    precedent for refusing values; the descriptions RFC decided
    `ext-about`'s check for keys only, because its values are free text.
    Not (a) or (c): a misspelt `rate` is a day that silently stands
    still — the typo Strict Mode exists to catch.

24. **Does the extension wait on the lights question?** Options: (a)
    wait until an RFC settles how a light's `direction` relates to its
    entity's rotation and what a directional light of intensity 0 draws;
    (b) proceed on the two stated assumptions ("The sun's light", under
    "What follows"). **Decided (2026-12-05): (b).** A claiming reader
    sets the beam in world space and reads neither `direction` nor the
    rotation; only what a reader without the extension draws depends on
    the question, and the assumptions cover that for a sun written as
    advised. Case 13 is recorded for the lights question and is not a
    landing condition, so the reference renderer's floor of 100 lux
    stands until that question is settled. Not (a): nobody has opened
    that question, so the wait would have no end.

### For version 0.2: clouds and weather

Recorded so the shape is argued once; under decision 2(b) these are
decided when a producer writes clouds or weather.

25. **Clouds.** Options: (a) defer; (b) `clouds.cover`, 0 to 1, the
    fraction of the sky covered, default 0, keyable; (c) cover, base
    height and drift, the field offset by `drift × t`. **Recorded
    (2026-12-05) for when 0.2 enters: (b),** and cover changes no light,
    fog, ambient or sky value — a writer who wants a dim, cloudy noon
    keys it. The one number a tool's "cloudy" maps to; a height and a
    drift are look. Not (c), until a producer writes them; not letting a
    viewer dim the sun for cover, a light rule a viewer would invent.

26. **Weather kinds.** Options: (a) defer; (b) `none`, `rain`, `snow`,
    default `none`; (c) `snow` only, the kind a producer holds.
    **Recorded (2026-12-05) for when 0.2 enters: (b),** and weather,
    like cover, changes no light value. Rain to see pairs with the rain
    to hear the format already holds. Fog is not a kind: it is a core
    field. Hail, thunder and lightning wait: lightning at random needs a
    seed. Not (c), which leaves the paired sound with no sight.

27. **Weather intensity.** `weather.intensity`, 0 to 1, keyable as
    `weather_intensity`. Default options: 0.5, the default of the
    ambience `Rain` sound's own `intensity`, or 1. **Recorded
    (2026-12-05) for when 0.2 enters: 0.5.** Not 1, which differs from
    the sound's default for no reason.

28. **Weather and the ambience sound.** Options: (a) linked, a viewer
    derives sound from weather — a sound rule a viewer would invent; (b)
    linked by name, `weather.ambience` naming a layer whose volume
    follows intensity — a reference across two blocks that `SetAmbience`
    and `SetEnvironment` each replace whole; (c) kept apart: a writer
    that sets `rain` SHOULD keep a matching `Rain` layer, and a tool
    SHOULD offer to change both. **Recorded (2026-12-05) for when 0.2
    enters: (c).** Not (a) or (b), for the reasons given.

29. **Weather over time, and its look under strict determinism.**
    Options: (a) static, changed only by edits; (b) intensity keyed by
    hour, the kind not; (c) spells drawn from a seeded stream.
    **Recorded (2026-12-05) for when 0.2 enters: (a) and (b); (c)
    deferred**, and a viewer MUST NOT draw the look of clouds or
    precipitation from the
    [`ext-strict-determinism`](../extensions/strict-determinism.md)
    generator, so a viewer that draws rain and one that draws none
    advance that stream alike; each drop's placement is look, which
    nothing asserts and no trigger observes. When (c) is wanted it
    follows `ext-npc`: its own stream (decision 12), a seed writers MUST
    write, absent reading as 0 (decision 13), in a round of bounded
    length (decision 4) — and the sentence now on the strict-determinism
    page covers a stream an extension states and seeds itself. Not (c)
    now, for a seed rule with no writer.

## What follows

These are not choices: they follow from the format, from `ext-h3`, or
from the decisions above, and the page would state them.

### The block wins

A claiming reader evaluates the block and never reads an at-rest copy.
Where a copy and the block disagree — after a core-only edit, a merge,
or a writer that skipped the copies — the block is what it draws.

### The frame and the sun block

East is +X, up is +Y, north is −Z. This follows `ext-h3`'s cell frame
(+X east, +Y up, +Z south) and the core's right-handed, Y-up
conventions; north at +Z would give a package carrying both extensions
two norths. A vector toward the sun is `(E, U, −N)`; the light shines
along its negation. Both forms are evaluated in world space; the
expected values in conformance are computed in double precision, and
the tolerances under "Conformance" are what a reader must meet.

| Field | Form | Required | Absent reads as |
|---|---|---|---|
| `illuminance` | both | yes (lux, ≥ 0) | the block is skipped |
| `color` | both | no | the light's colour stands |
| `altitude_deg` | fixed | yes, with `azimuth_deg` | — |
| `azimuth_deg` | fixed | yes, with `altitude_deg` | — |
| `latitude_deg` | hour | writers MUST write it | 0 |
| `declination_deg` | hour | no | 0 |

A block that carries `altitude_deg` or `azimuth_deg` is the fixed form;
any other block is the hour form.

- **Fixed form**: `altitude_deg` (above the horizon) and `azimuth_deg`
  (clockwise from north seen from above): `E = cos(alt)·sin(az)`,
  `N = cos(alt)·cos(az)`, `U = sin(alt)`. The hour is not read.
- **Hour form**: `latitude_deg` φ, north positive; `declination_deg` δ,
  the sun's angle north of the sky's equator — 0 at an equinox, about
  +23.4 at the northern midsummer; and the hour angle, the sun's
  progress from noon, `h = 15° × (hour − 12)`:
  `E = −cos δ·sin h`, `N = cos φ·sin δ − sin φ·cos δ·cos h`,
  `U = sin φ·sin δ + cos φ·cos δ·cos h`. At the equator on an equinox
  the sun rises due east at 6, stands overhead at 12 and sets due west
  at 18.

### The hour

```
hour(t) = wrap(start_hour + rate × t / 3600)
wrap(x) = x − 24 × floor(x / 24), and a result of 24 reads as 0
```

The result is in [0, 24). (In double arithmetic `wrap` of a tiny
negative number returns exactly 24, hence the clause.) Hours compare on
the 24-hour circle. A seek lands on the hour the formula gives; a
replay uses the same `t` as the behaviors, so the sun and every moving
entity agree. Nothing is stepped, nothing is wall-clock, and no op is
written as the day passes.

### The keys

Per field: take the keys that carry it, in order of `hour`. One key
gives a constant. Otherwise, between consecutive keys `i` and `j` (the
last key's successor is the first), with `span = wrap(hⱼ − hᵢ)` and
`s = wrap(H − hᵢ) / span`, the value is `vᵢ + s × (vⱼ − vᵢ)`, component
by component. A field no key carries keeps its block value (the sun's
and the sky's) or its core value (the environment's).

### The sun's light

A claiming reader sets the sun light's beam to the derived direction in
world space, its intensity to the block's illuminance after the keys and
the step, and its colour to the block's colour after the keys. The
light's shadows stay as authored.

**Two assumptions about lights**, which concern only what a reader
without the extension draws from the copies:

- a directional light's `direction` is the world-space way its light
  travels when the entity is a root with no rotation, as the conformance
  worlds and the reference renderer already have it; so a writer SHOULD
  make the sun a root entity with no rotation, no behaviors and no shape
  or mesh, and under every rule that keeps `direction` as the beam that
  light draws the same beam at rest in every reader;
- a directional light of intensity 0 draws no light, so the copy of a
  sun below the horizon lights nothing. No page states this today, and
  the reference renderer in this repository does not keep it ("The
  cost").

### Values a reader cannot read

A reader that is not an authority follows the must-ignore rule and
never runs on a value it cannot read, as the motion text does for a
non-finite field:

- an unknown inner key is carried and skipped;
- a key list that is not strictly increasing, or holds a non-finite
  number or an hour outside [0, 24), is skipped whole, and the block and
  core values stand;
- a key that carries `background_color` beside a `horizon_color` has
  that field skipped; `sun_illuminance` and `sun_color` with no sun
  block are skipped;
- a non-finite `start_hour` or `rate` reads as its default;
- a sun block without `illuminance`, a fixed form missing an angle, or
  a sun block on an entity without a directional light is skipped, and
  the light stays as authored; a fixed form that also carries the hour
  form's fields uses the fixed form;
- with two readable sun blocks, the lowest id drives (decision 16).

### Viewers

A Viewer that does not claim the extension draws the core environment,
the authored lights and nothing else; with true copies that is the
world at its start hour.

A Viewer that claims it:

- **MUST** evaluate the hour, the sun and the keyed values at the `t` it
  uses for behaviors, and apply them: the sun light's direction,
  intensity and colour; the background, sky, ambient and fog values. A
  reader that implements the Viewer profile alone, and runs no
  behaviors, evaluates at `t = 0`.
- **MUST NOT** add a day model, a weather rule or a sun conversion of
  its own.

This page promises no bit-exact direction or brightness, under
`ext-strict-determinism` or otherwise: the forms use `sin` and `cos`,
which floating point does not round alike on every platform, and near
the horizon step that can decide whether a sun is lit. A reader that
draws the world at rest — worldwalk on Android does, per [the
motion-behaviors RFC](motion-behaviors.md) — claims the extension by
evaluating at `t = 0` and reading the light that carries the sun block.

### Where the line falls with the neighbouring blocks

What a viewer draws, and the name of the tool choice that produced it,
is in this extension; text only a reader of text uses is in `ext-about`.
The setting's "a fishing town on a northern coast, late autumn" is
`ext-about`; `latitude_deg` 60, `declination_deg` −10, `start_hour` 17
are here, and the setting never sets the sun. `ext-provenance`'s `biome`
stays lineage; a sky must not change when a tool strips it. `ext-h3`'s
frame places the package on the globe; this block's latitude is
authored (decision 13). `meta`'s `style_ref`, `variation` and `tags` do
not hold the preset label (decision 18).

## The round trip

What each producer would write under the decisions, and what it
loses.

- **Gen's sky tool.** The preset becomes `sky.preset`; the ambient
  values reach the core fields as they already do (`ambient_intensity ×
  1000`); the sun becomes a sun block on a directional light, with
  `illuminance` = `sun_intensity × 10000` and the fixed form's angles
  from the tool's parameters. The fog does not map exactly: the tool's
  fog runs from a start to an end, the format's is a density with no
  stated falloff; the producer chooses a density, and the start is lost.
- **Gen's world builder.** Its own time of day, 0 to 1, maps to
  `start_hour = wrap(24 × value)`, so its 1.0 (midnight) writes 0.
- **Previs.** It keeps writing `meta.time_of_day` and adds the same
  hour as `start_hour` with `rate` 0; for an exterior or mixed scene its
  hour's sky, ambient and sun values become the core values and the sun
  block's `illuminance` and `color`, with no key, and its sun light gets
  a sun block in the fixed form.
- **Verse.** Its two sky stops become `zenith_color` and
  `horizon_color`; its background stays the lower stop. Its snow waits
  for 0.2.

**Gen's cost.** For three of its five presets the sky tool draws the sun
far from where its parameters, and so the round trip, put it — 30° apart
for `day`, 90° for `sunset`, 110° for `night`; `overcast` and `custom`
agree — and it never applies a preset's own fog. A world saved through
this extension holds the sun the parameters describe, not the one its
author saw, until the producer draws the sun its parameters describe.
Its `night` sun, 10° below the horizon, reads as 0 under decision 15.

## Conformance

None is added by this RFC. The extension needs:

- **An assertion kind**, say `environment_at`: at `time_s`, the hour,
  the sun's direction (by angle, as `posed` compares rotations), its
  illuminance and colour, and any sky, ambient or fog value. It needs
  tolerance fields of its own, since
  [`conformance/README.md`](../../conformance/README.md) defines only
  `length` and `angle_degrees`, chosen as those were, from a float32
  measurement: the hour within 5e-5 h on the 24-hour circle — 7.5e-4° of
  hour angle, under the direction's 1e-3° — which a float32 evaluation
  stays within up to 120 day-hours from the start (|rate × t| ≤
  432 000); the error grows with |rate × t|, so a case further out is
  one the generator has measured within the figure in float32; the
  direction within the suite's 1e-3°; an illuminance or
  `ambient_intensity` within a relative 1e-6 or an absolute 1e-3,
  whichever is larger, so an expected 0 has a floor; a density within
  1e-6; a colour component within 1e-4.
- **A generator** that writes the outcome files from an evaluator
  written from the formulas, as `outcomes/generate-motion.mjs` does for
  the motion behaviors, and **a runner** in each claiming reference.
- **A conformance world**, and **authoring cases** in
  `conformance/authoring/cases.json`, whose receipt warnings
  (decision 5(a)) use the existing `warnings_contain`.

**A rule for the cases: none sits on a discontinuity.** At the horizon
step a case asserts the direction alone, and the brightness on either
side. At hour 6 on the equator `U` is 6.1e-17 in double and −4.4e-8 in
float32: two honest readers disagree on the step there, and the format
does not ask them to agree.

The cases (the sun in the hour form unless named):

1. **The equatorial day.** φ = 0, δ = 0, `rate` 0, `illuminance` 10 000.
   Hour 6: beam (−1, 0, 0), direction only. Hours 3 and 5: brightness
   0. Hour 7: 10 000. Hour 9: beam (−0.7071, −0.7071, 0) at 10 000.
   Hour 12: (0, −1, 0).
2. **The two forms agree.** φ = 30, δ = 0, hour 12, and a fixed sun at
   altitude 60, azimuth 180: both beams are (0, −0.8660, −0.5).
3. **A moving day and a seek.** `start_hour` 0, `rate` 60: at `time_s`
   1800 the hour is 6 (direction only); at 1980 it is 9 and matches case
   1's hour 9, evaluated directly.
4. **Wrapping.** 22 / 60 / `time_s` 600: hour 8. 1 / −60 / 120: hour
   23. 3.3 / −1.1 / 10 800: hour 0, compared on the circle (a reader's
   24.0 or 23.9999999 passes).
5. **Keys.** Keys at 6 (`fog_density` 0) and 18 (0.02): 0.01 at hour 12,
   0.01 at hour 0 across the wrap, 0.015 at 21. One key gives its value
   at every hour; a field no key carries reads its core value.
6. **The keys, then the step.** The sketch's world: at hour 4 the keyed
   `sun_illuminance` is 1333.3 and the sun is 25.7° below the horizon,
   so the brightness is 0; at 17 it is 8000 and the beam is (0.9659,
   −0.2241, −0.1294).
7. **A day that starts at night.** φ = 0, δ = 0, `start_hour` 0, `rate`
   60, `illuminance` 10 000, no keys: brightness 0 at `time_s` 0, 10 000
   at `time_s` 720 (hour 12).
8. **An edit to the rate.** Decision 11's numbers: 16, then 6 after the
   rate is set to 0, 11 after it is set to 30, and 16 held by start 16,
   rate 0.
9. **The sky and the background.** A sky with both stops and keys at 12
   and 18 carrying `horizon_color`: the evaluated background is the
   keyed `horizon_color`, and a key carrying `background_color` is
   skipped.
10. **The copies.** The sketch's world: its core values,
    `meta.time_of_day` and the light's `direction` and `intensity`
    equal, within the tolerances, the evaluated values at `time_s` 0.
11. **Round trip.** The environment block survives `SetEnvironment`, a
    `ModifyWorld` whose merge patch changes only `time_of_day.rate`, its
    inverse, and the fold; the sun block survives `ModifyEntity` and its
    inverse, and a `ModifyEntity` carrying the block replaces it whole —
    in all five references.
12. **Authority cases**, for an implementing authority. Refused, each
    with its JSON pointer: a misspelt inner key; `start_hour` 25; a sun
    block without `illuminance`; `keys` with no `time_of_day` block;
    keys out of order; a fixed-form sun with `latitude_deg`; a sun block
    on a point light; a `ModifyEntity` that turns the sun into a point
    light; a second light with a sun block; a key carrying
    `background_color` beside a `horizon_color`. Committed: `start_hour`
    24, read as 0; a batch that changes `start_hour` and not its copies,
    with a receipt warning naming each untrue copy.
13. **A directional light of intensity 0** draws no light — a case for
    renderers, under the second assumption about lights, recorded for
    the lights question and not a landing condition (decision 24).

## What is not here

- How a sky, a cloud, rain or snow looks; any pixel promise.
- A physical sky model; a sky texture or environment map, which would be
  an asset reference and its own RFC.
- A moon, stars, more than one sun, and a declination that changes with
  a date: seasons and calendars.
- Anything else reading the hour: no trigger event, no behavior, and no
  other light — a lamp that comes on at dusk — follows it. Those need a
  core way to read the hour and are their own RFC.
- Clouds and weather in 0.1 (decision 2); lightning, thunder, hail and
  weather drawn at random (decision 29); wind as a force, which is
  `ext-physics`'s.
- Local fog volumes, and weather that differs by place.
- The core questions this extension inherits and does not settle: what
  `fog_density` means as a falloff, how a light's `direction` relates to
  its entity's rotation, and what a directional light of intensity 0
  draws.
- A deprecation of `meta.time_of_day`, which would be a versioning-policy
  question.

## The cost

- **Spec:** a page, `spec/extensions/atmosphere.md`; a registry entry
  (`version` 0.1, `status`, `spec`, `rfc`, `notes`); the registry bullet
  and the count of proposed extensions in [`spec/README.md`](../README.md);
  a sentence in the world document, "Scene-wide settings"; an extension
  schema file under `schema/extensions/`.
- **Every reference:** `ext-atmosphere` in the registered list and the
  tests that pin its count — eight names on main, nine with this one,
  ten once `ext-about` lands. Parse, fold, merge patch, inverse and
  write need nothing new: every reference already carries an `ext-*`
  key in the environment and on an entity. No change to
  `world.schema.json`, to a type or to a fold; no entity reference under
  decision 3(b). Nothing is placed on `meta` but the existing typed
  `time_of_day`, whose schema text does not change, and nothing waits on
  the descriptions RFC's `meta` map.
- **A reference that implements it:** an evaluator — the hour, the two
  sun forms, the keys — returning the hour, the sun's direction,
  illuminance and colour, and every keyed value at `t`; for an
  authority, the strict reader (decisions 22, 23), the cross-field
  checks "whichever of the two the batch changed" (decisions 16, 17,
  23) and decision 5's duty, over `SetEnvironment.env`,
  `ModifyWorld.patch.environment`, `meta`, `SpawnEntity` and
  `ModifyEntity`. In Rust the authority is a new strict path: it has no
  environment key check today — a misspelt core environment key, or an
  unregistered `ext-*` key there, commits — a gap of its own, with no
  authoring case touching the environment.
- **Conformance:** the `environment_at` kind and its tolerances, a
  generator, a runner per claiming reference, a world, and authoring
  cases, which assert warnings with the existing `warnings_contain`;
  only decision 5(b3) would need a new form.
- **Decision 5's copies:** whatever is chosen, a copy can be untrue
  after a merge, after an authority that does not implement the
  extension, or from a direct writer; under 5(a) an implementing
  authority evaluates every batch to warn; under 5(b) it also adds ops
  on three objects or refuses authors who know only the core.
- **The environment as one value on a merge** (decision 1), and `meta`
  with it (decision 4): a larger block, more chances that two branches
  undo each other.
- **The reference renderer** in this repository floors a directional
  light's intensity at 0.01 of its 10 000-lux unit, so the copy of a sun
  below the horizon, `intensity` 0, draws there at 100 lux travelling
  upward — case 7's world at rest from straight below, Gen's `night`
  copy along (0, 0.1736, 0.9848). It is the failure decisions 6 and 15
  are argued from, in the one renderer this repository holds. Case 13
  would catch it; it is recorded for the lights question and is not a
  landing condition, so the floor stands until that question is
  settled (decision 24).
- **Producers:** write the block and its copies. Gen loses its fog start
  and its below-horizon night sun, and saves the sun its parameters
  describe rather than the one its tool drew (above).
- **Core, later:** under decision 1(a), if proposed by its own RFC.

## Landing condition

The maintainer decided the 24 points of version 0.1 on 2026-12-05,
under decision 2(b), with 25 to 29 recorded for when 0.2 enters. The
extension enters the registry as proposed, version 0.1, with its
page; it becomes experimental with a reference evaluator, an
implementing authority for the authoring cases, the conformance
machinery and cases 1 to 12 above; case 13 waits on the lights question
(decision 24). Per CONTRIBUTING, it merges with two
implementers' sign-off — today, the reference fold implementation in
`js/` and a renderer — and leaves experimental when two implementers
sign off and a producer ships a package using it.
