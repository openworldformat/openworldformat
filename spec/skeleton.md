# The world document at a glance

> Generated from the schemas by `schema/generate-skeleton.mjs`: never edit
> this page by hand. Regenerate it after a schema change with
> `node schema/generate-skeleton.mjs`; `--check` fails when it differs.

This page is a reading aid: the whole world document on one page, a
section per schema definition, each in the shape the JSON takes in
`manifest.json`. It is generated from the schema and adds nothing to it.
Where the two differ, the schema is right and the generator has a bug.
It is not a valid world: the `//` notes and the type words are not JSON.

The rules the schema cannot state are in [the world document](world.md)
and [the state document](state.md). The schemas are
[`world.schema.json`](../schema/world.schema.json),
[`state.schema.json`](../schema/state.schema.json) and the extension
schemas in [`schema/extensions/`](../schema/extensions/), written in JSON Schema draft 2020-12.

## Reading a note

A member reads `"name": type,  // notes`. The type is a JSON type
(`string`, `boolean`, `integer`, `number`), a numeric format the
schema names (`float`, `uint32`, …), a literal, an array
(`[float, float, float]` when its length is fixed), an object written
out in place, or the name of a definition, linked below the block.
`"<key>"` stands for any key of a map. The notes come in this order:
`required`, the default, `may be absent` (the member may be null or
left out), the allowed values, the bounds, the entity-reference
marker, and the first sentence of the member's description.
`no other members` marks a closed object: a validator refuses a
member it does not name, where elsewhere an unknown member rides
along. A definition that takes one of several forms lists each, in
the form its JSON takes. An object written with its one member on
the opening line (`{ "Sphere": {`) holds that member; `optional`
marks one that need not be there.

"Rules among its members", under a block, lists what the schema
asks of the members together: "`a` needs `b`" for a member that
needs another, and for any other rule the first sentence of each
description in it, or a line that names the rule as not shown and
links its schema.

## Outline

The manifest's members and, one level down, theirs; the state
document's after it. Each has its section below.

```jsonc
// manifest.json (WorldManifest)
{
  "ambience": [{ "name", "source", "volume" }],
  "avatar": { "height", "model_entity", "movement_speed", "pov",
              "spawn_look_at", "spawn_position" },
  "camera": { "fov_degrees", "look_at", "position" },
  "creations": [{ "bbox_half", "entities", "extra", "id", "name", "parts",
                  "semantic_category" }],
  "entities": [{ "audio", "behaviors", "chunk", "creation_id", "extra", "id",
                 "instance_of", "light", "material", "mesh_asset",
                 "modulations", "name", "parent", "shape", "transform",
                 "triggers" }],
  "environment": { "ambient_color", "ambient_intensity", "background_color",
                   "extra", "fog_color", "fog_density" },
  "meta": { "compliance", "description", "ext-provenance", "extra", "name",
            "source", "style_ref", "tags", "time_of_day", "variation",
            "variation_group" },
  "next_entity_id",
  "soundtrack": { "artist", "beat_offset", "bpm", "duration", "energy",
                  "license", "path", "sections", "stems", "title" },
  "tours": [{ "autostart", "description", "loop_tour", "mode", "name", "pov",
              "speed", "waypoints" }],
  "version"
}

// state.json (StateDocument)
{
  "format_version",
  "fields": { "<key>": { "type", "initial" } }
}
```

## The world document

`manifest.json` and every snapshot, from [`world.schema.json`](../schema/world.schema.json).

### WorldManifest

Top-level world manifest — everything needed to save/load a world.

```jsonc
{
  "ambience": [AmbienceLayerDef],  // The ambient soundscape: layered procedural or sampled sound with no position.
  "avatar": AvatarDef,  // may be absent; Avatar configuration.
  "camera": CameraDef,  // may be absent; Default camera position/orientation.
  "creations": [CreationDef],  // Compound creations.
  "entities": [WorldEntity],  // Entities (inline for small worlds).
  "environment": EnvironmentDef,  // may be absent; Environment settings (background, ambient light, fog).
  "meta": WorldMeta,  // required; World metadata (name, description, tags, …).
  "next_entity_id": integer,  // default 1; 0 to 9007199254740991; Next entity ID to allocate, bounded by `MAX_ENTITY_ID` (2^53 − 1) so ids stay JSON-safe in every reader.
  "soundtrack": SoundtrackDef,  // may be absent; The song this world performs to, with the analysis that drives entity modulations.
  "tours": [TourDef],  // Guided tours.
  "version": uint32  // required; ≥ 0; Schema version for forward/backward migration.
}
```

Refers to [AmbienceLayerDef](#ambiencelayerdef), [AvatarDef](#avatardef), [CameraDef](#cameradef), [CreationDef](#creationdef), [WorldEntity](#worldentity), [EnvironmentDef](#environmentdef), [WorldMeta](#worldmeta), [SoundtrackDef](#soundtrackdef), [TourDef](#tourdef).

### AmbienceLayerDef

A single ambient audio layer.

```jsonc
{
  "name": string,  // required; Layer name (e.g., "wind", "rain").
  "source": AudioSource,  // required; The sound source.
  "volume": float  // required; Volume (0.0–1.0).
}
```

Refers to [AudioSource](#audiosource).

### AudioSource

What sound to produce — unified taxonomy of all sound types.

```jsonc
// exactly one of these 14 forms (oneOf):
{ "Wind": {
  "gustiness": float,  // default 0.5
  "speed": float  // default 0.5
} }
{ "Rain": {
  "intensity": float  // default 0.5
} }
{ "Forest": {
  "bird_density": float,  // default 0.5
  "wind": float  // default 0.5
} }
{ "Ocean": {
  "wave_size": float  // default 0.5
} }
{ "Cave": {
  "drip_rate": float,  // default 0.5
  "resonance": float  // default 0.5
} }
{ "Stream": {
  "flow_rate": float  // default 0.5
} }
{ "Water": {
  "turbulence": float  // default 0.5
} }
{ "Fire": {
  "crackle": float,  // default 0.5
  "intensity": float  // default 0.5
} }
{ "Hum": {
  "frequency": float,  // default 220
  "warmth": float  // default 0.5
} }
{ "WindEmitter": {
  "pitch": float  // default 1
} }
{ "Custom": {
  "filter_cutoff": float,  // default 1000
  "filter_type": FilterType,  // default "lowpass"
  "waveform": WaveformType  // default "sine"
} }
{ "Abc": { "notation": string } }  // ABC notation music score.
// External audio file reference.
{ "File": {
  "looping": boolean,  // default true
  "path": string  // required
} }
"Silence"  // Silence (placeholder / mute).
```

Refers to [FilterType](#filtertype), [WaveformType](#waveformtype).

### FilterType

Audio filter type.

```jsonc
string  // one of "lowpass", "highpass", "bandpass"
```

### WaveformType

Waveform type for custom audio synthesis.

```jsonc
string  // one of "sine", "saw", "square", "white_noise", "pink_noise", "brown_noise"
```

### AvatarDef

Avatar configuration describing the user/explorer presence in a world.

```jsonc
{
  "height": float,  // default 1.8; Avatar eye-height above ground (used for first-person eye level).
  "model_entity": EntityRef,  // may be absent; entity reference: a name is accepted at intake, an id once saved; Entity reference of the 3D model representing the avatar (3rd-person).
  "movement_speed": float,  // default 5; Movement speed in units per second.
  "pov": PointOfView,  // default "third_person"; Camera point-of-view mode.
  "spawn_look_at": [float, float, float],  // default [0, 0, 0]; Initial look direction.
  "spawn_position": [float, float, float]  // default [0, 0, 5]; Where the avatar spawns in the world.
}
```

Refers to [EntityRef](#entityref), [PointOfView](#pointofview).

### EntityRef

Cross-entity reference — used in behaviors, parenting, audio attachment.

```jsonc
// any of these 2 forms (anyOf):
EntityId  // Stable reference by numeric ID (for persisted worlds).
string  // Human-readable reference by name (for LLM tool calls).
```

Refers to [EntityId](#entityid).

### EntityId

Stable, monotonically increasing entity identifier.

```jsonc
integer  // 0 to 9007199254740991
```

### PointOfView

Camera point-of-view mode.

```jsonc
// exactly one of these 2 forms (oneOf):
"first_person"  // Camera at avatar eye level; avatar model not visible.
"third_person"  // Camera orbits behind/above the avatar; avatar model visible.
```

### CameraDef

Camera definition.

```jsonc
{
  "fov_degrees": float,  // default 45; Vertical field of view in degrees.
  "look_at": [float, float, float],  // default [0, 0, 0]; Camera look-at target [x, y, z].
  "position": [float, float, float]  // default [5, 5, 5]; Camera position [x, y, z].
}
```

### CreationDef

A compound creation — a named group of entities that form a logical object.

```jsonc
{
  "bbox_half": [float, float, float],  // default [0, 0, 0]; Bounding box half-extents [x, y, z] for the entire creation.
  "entities": [EntityId],  // default []; entity reference: an id only, never a name; Entity IDs that make up this creation.
  "extra": { … },  // default {}; any members; Extension fields (`ext-*`), namespaced and must-ignored: what a reader doesn't understand rides along unchanged.
  "id": CreationId,  // required; Unique creation identifier.
  "name": string,  // required; Human-readable name (e.g., "oak_tree", "stone_bridge").
  "parts": [WorldEntity],  // The definition, when the creation is reusable: a tree of entities in the creation's own coordinates, with ids and parents local to it.
  "semantic_category": SemanticCategory  // may be absent; Semantic category for search and classification.
}
```

Refers to [EntityId](#entityid), [CreationId](#creationid), [WorldEntity](#worldentity), [SemanticCategory](#semanticcategory).

### CreationId

Unique identifier for a compound creation (group of entities).

```jsonc
integer  // 0 to 9007199254740991
```

### WorldEntity

A single entity in the world.

```jsonc
{
  "audio": AudioDef,  // may be absent; Audio source — spatial or ambient.
  "behaviors": [BehaviorDef],  // default []; Behaviors stack — multiple can be active simultaneously.
  "chunk": ChunkCoord,  // may be absent; Spatial chunk assignment (for large worlds).
  "creation_id": CreationId,  // may be absent; If this entity belongs to a compound creation.
  "extra": { … },  // default {}; any members; Extension fields (`ext-*`), namespaced and must-ignored: what a reader doesn't understand rides along unchanged (the physics extension's body component lives here today).
  "id": EntityId,  // required; Stable numeric identifier.
  "instance_of": InstanceOf,  // may be absent; Places a copy of a reusable creation here, with per-part overrides (see `crate::instance`).
  "light": LightDef,  // may be absent; Light source — can coexist with shape (e.g., glowing orb).
  "material": MaterialDef,  // may be absent; PBR material properties.
  "mesh_asset": MeshAssetRef,  // may be absent; Reference to an imported mesh asset (alternative to Shape).
  "modulations": [ModulationDef],  // default []; Signal-driven modulations (soundtrack energy, beat, oscillators) stacked on top of the authored values.
  "name": EntityName,  // required; Human-readable name.
  "parent": EntityId,  // may be absent; entity reference: a name is accepted at intake, an id once saved; Parent entity (for hierarchy).
  "shape": Shape,  // may be absent; Parametric shape — never loses dimension info.
  "transform": WorldTransform,  // default {"position": [0, 0, 0], "rotation_degrees": [0, 0, 0], "scale": [1, 1, 1], "visible": true}; Spatial transform.
  "triggers": [TriggerDef]  // default []; Events and the actions they run (see `crate::trigger`).
}
```

Refers to [AudioDef](#audiodef), [BehaviorDef](#behaviordef), [ChunkCoord](#chunkcoord), [CreationId](#creationid), [EntityId](#entityid), [InstanceOf](#instanceof), [LightDef](#lightdef), [MaterialDef](#materialdef), [MeshAssetRef](#meshassetref), [ModulationDef](#modulationdef), [EntityName](#entityname), [Shape](#shape), [WorldTransform](#worldtransform), [TriggerDef](#triggerdef).

### AudioDef

Audio component attached to an entity.

```jsonc
{
  "kind": AudioKind,  // default "ambient"; High-level audio category.
  "radius": float,  // may be absent; Spatial radius.
  "rolloff": Rolloff,  // default "inverse_square"; Distance rolloff model for spatial audio.
  "source": AudioSource,  // required; The sound source — what to play.
  "volume": float  // default 1; Volume multiplier (0.0–1.0).
}
```

Refers to [AudioKind](#audiokind), [Rolloff](#rolloff), [AudioSource](#audiosource).

### AudioKind

High-level audio category — determines mixing bus and behavior.

```jsonc
// exactly one of these 3 forms (oneOf):
"ambient"  // Environmental background (wind, rain, etc.)
"sfx"  // Sound effects (spatial, one-shot or looping).
"music"  // Music track.
```

### Rolloff

Distance rolloff model for spatial audio.

```jsonc
string  // one of "inverse_square", "linear", "exponential"
```

### BehaviorDef

Declarative behavior definition — data, not code.

```jsonc
// any of these 8 forms (anyOf):
// Orbit around a center entity or point.
{ "Orbit": {
  "axis": [float, float, float],  // default [0, 1, 0]; Orbit axis, of any length, normalized when read, in the parent frame.
  "center": EntityRef,  // may be absent; entity reference: a name is accepted at intake, an id once saved; Entity to orbit around (mutually exclusive with `center_point`).
  "center_point": [float, float, float],  // may be absent; Fixed point to orbit around `[x,y,z]`, used when `center` is absent.
  "phase": float,  // default 0; Initial phase angle in degrees.
  "radius": float,  // default 5; Orbit radius.
  "speed": float,  // default 36; Orbital speed in degrees per second.
  "tilt": float  // default 0; Orbit tilt in degrees: the inclination of the plane, which tips about −forward (the start direction crossed with the axis, right × axis), keeping the radius, so the start leans toward +axis.
} }
// Spin (rotate) around a local axis: the angle at time `t` is `speed × t + phase`, about `axis` through `pivot`.
{ "Spin": {
  "axis": [float, float, float],  // default [0, 1, 0]; Local axis to spin around.
  "phase": float,  // Degrees added to the angle at time zero.
  "pivot": [float, float, float],  // The point the entity turns about, in its local frame — the frame its shape is defined in, metres, before the transform's scale: the origin by default, `[0, -height/2, 0]` for a shape's base.
  "speed": float  // default 90; Rotation speed in degrees per second.
} }
// Bob up and down (sinusoidal oscillation along an axis).
{ "Bob": {
  "amplitude": float,  // default 0.5; Amplitude (distance from center in each direction).
  "axis": [float, float, float],  // default [0, 1, 0]; Axis of oscillation.
  "frequency": float,  // default 0.5; Oscillation frequency in Hz.
  "phase": float  // default 0; Phase offset in degrees.
} }
// Turn the entity's local +Z toward the target entity's origin, replacing the rotation.
{ "LookAt": {
  "target": EntityRef  // required; entity reference: a name is accepted at intake, an id once saved; Entity to look at.
} }
// Scale pulsation (breathing effect): the scale at time `t` is `min + (max − min) × (sin(2π × frequency × t + phase) + 1) / 2`, about `pivot`.
{ "Pulse": {
  "frequency": float,  // default 0.5; Pulse frequency in Hz.
  "max_scale": float,  // default 1.1; Maximum scale multiplier.
  "min_scale": float,  // default 0.9; Minimum scale multiplier.
  "phase": float,  // Degrees added to the wave's argument at time zero.
  "pivot": [float, float, float]  // The point the entity scales about, in its local frame — the frame its shape is defined in, metres, before the transform's scale: the origin by default, `[0, -height/2, 0]` to keep a shape's base on the ground.
} }
// Follow a path of waypoints in sequence.
{ "PathFollow": {
  "mode": PathMode,  // default "loop"; Loop mode: "loop" walks the closing leg back to the first waypoint, "ping_pong" reverses at each end, "once" stops at the last waypoint.
  "orient_to_path": boolean,  // default false; Face the way it goes (local +Z), snapping at each corner.
  "speed": float,  // default 2; Movement speed in units per second.
  "waypoints": [[float, float, float]]  // required; Ordered waypoints `[[x,y,z], ...]`, absolute positions in the parent frame.
} }
// Bouncing on a surface with gravity.
{ "Bounce": {
  "damping": float,  // default 0.7; Energy retained per bounce, clamped to `0..=1`: a rebound's speed keeps √damping.
  "gravity": float,  // default 9.8; Gravity acceleration (units/s^2).
  "height": float,  // default 3; The height it is dropped from, above `surface_y`.
  "surface_y": float  // default 0; Surface Y level to bounce on.
} }
// Swing (a pendulum): a rotation about a local axis through a pivot that oscillates — the angle at time `t` is `amplitude × sin(2π × frequency × t + phase)` — a hanging sign, a bell, a seat on its ropes.
{ "Swing": {
  "amplitude": float,  // default 30; How far it swings each way, in degrees.
  "axis": [float, float, float],  // default [1, 0, 0]; Local axis to swing about.
  "frequency": float,  // default 0.5; Swings per second, in Hz.
  "phase": float,  // Degrees added to the wave's argument at time zero.
  "pivot": [float, float, float]  // The point the entity swings about, in its local frame — the frame its shape is defined in, metres, before the transform's scale: the origin by default, `[0, height/2, 0]` for a shape's top.
} }
```

Refers to [EntityRef](#entityref), [PathMode](#pathmode).

### PathMode

Path follow loop mode: "loop" goes round the waypoints and back along the closing leg to the first; "ping_pong" goes to the last waypoint and back, reversing at each end; "once" goes to the last waypoint, and stays there.

```jsonc
string  // one of "loop", "ping_pong", "once"
```

### ChunkCoord

2D chunk coordinate for spatial partitioning.

```jsonc
{
  "x": int32,  // required
  "y": int32  // required
}
```

### InstanceOf

What an instance entity places: a reusable creation, with per-part changes.

```jsonc
{
  "creation": CreationId,  // required; The creation whose `parts` this entity places.
  "overrides": [PartOverride]  // Changes to single parts of this copy, by part name.
}
```

Refers to [CreationId](#creationid), [PartOverride](#partoverride).

### PartOverride

A change to one part of one instance.

```jsonc
{
  "part": EntityName,  // required; The part's name in the definition (`CreationDef::parts`).
  "patch": EntityPatch,  // The fields this instance changes.
  "removed": boolean  // This instance leaves the part out, with everything under it (OpenUSD deactivates a prim the same way).
}
```

Refers to [EntityName](#entityname), [EntityPatch](#entitypatch).

### EntityName

Human-readable entity name.

```jsonc
string
```

### EntityPatch

Patch for modifying an existing entity.

```jsonc
{
  "audio": AudioDef,  // may be absent
  "behaviors": [BehaviorDef],  // may be absent
  "extra": { … },  // default {}; any members; Extension fields (`ext-*`) this patch sets — or clears, on `None`.
  "instance_of": InstanceOf,  // may be absent
  "light": LightDef,  // may be absent
  "material": MaterialDef,  // may be absent
  "mesh_asset": MeshAssetRef,  // may be absent
  "modulations": [ModulationDef],  // may be absent
  "name": EntityName,  // may be absent
  "parent": EntityId,  // may be absent; entity reference: a name is accepted at intake, an id once saved
  "shape": Shape,  // may be absent
  "transform": WorldTransform,  // may be absent
  "triggers": [TriggerDef]  // may be absent
}
```

Refers to [AudioDef](#audiodef), [BehaviorDef](#behaviordef), [InstanceOf](#instanceof), [LightDef](#lightdef), [MaterialDef](#materialdef), [MeshAssetRef](#meshassetref), [ModulationDef](#modulationdef), [EntityName](#entityname), [EntityId](#entityid), [Shape](#shape), [WorldTransform](#worldtransform), [TriggerDef](#triggerdef).

### LightDef

Light source attached to an entity.

```jsonc
{
  "color": [float, float, float, float],  // default [1, 1, 1, 1]; Light color, sRGB-encoded RGBA in `0..=1`.
  "direction": [float, float, float],  // may be absent; Direction vector for directional/spot lights.
  "inner_angle": float,  // may be absent; Inner cone angle in radians (spot lights only).
  "intensity": float,  // default 1000; Intensity (lumens for Point/Spot, lux for Directional).
  "light_type": LightType,  // default "directional"; Type of light source.
  "outer_angle": float,  // may be absent; Outer cone angle in radians (spot lights only).
  "range": float,  // may be absent; Maximum range/radius for point and spot lights (in world units).
  "shadows": boolean  // default true; Whether this light casts shadows.
}
```

Refers to [LightType](#lighttype).

### LightType

Light source type.

```jsonc
string  // one of "directional", "point", "spot"
```

### MaterialDef

PBR material properties.

```jsonc
{
  "alpha_mode": AlphaModeDef,  // may be absent; Alpha blending mode.
  "base_color_texture": string,  // may be absent; Base colour (albedo) map, sRGB.
  "color": [float, float, float, float],  // default [0.8, 0.8, 0.8, 1]; Base color, sRGB-encoded RGBA in `0..=1` (what Bevy's `Color::srgba` reads; renderers convert to linear).
  "double_sided": boolean,  // may be absent; If true, both sides of faces are rendered.
  "emissive": [float, float, float, float],  // default [0, 0, 0, 0]; Emissive color, linear RGBA (values above 1 glow).
  "emissive_texture": string,  // may be absent; Emissive map, sRGB.
  "metallic": float,  // default 0; Metallic factor (0.0 = dielectric, 1.0 = metal).
  "metallic_roughness_texture": string,  // may be absent; Metallic-roughness map, linear: roughness in green, metallic in blue.
  "normal_map_texture": string,  // may be absent; Tangent-space normal map, linear.
  "reflectance": float,  // may be absent; Reflectance at normal incidence (default 0.5 = 4% reflectance).
  "roughness": float,  // default 0.5; Roughness factor (0.0 = mirror, 1.0 = matte).
  "unlit": boolean  // may be absent; If true, material ignores all lighting (flat shaded).
}
```

Refers to [AlphaModeDef](#alphamodedef).

### AlphaModeDef

Alpha blending mode (mirrors Bevy `AlphaMode`).

```jsonc
// exactly one of these 2 forms (oneOf):
string  // one of "opaque", "blend", "add", "multiply"
{ "mask": float }
```

### MeshAssetRef

Reference to an imported mesh asset (alternative to parametric Shape).

```jsonc
{
  "node": string,  // may be absent; Optional node name within the asset (for multi-node glTF files).
  "node_overrides": [NodeOverride],  // Changes to named nodes inside the asset, for this entity only: hide a branch, recolour a part.
  "path": string,  // required; Relative path to the asset file within the world's `assets/` directory.
  "sha256": string  // may be absent; SHA-256 of the file's bytes, lowercase hex.
}
```

Refers to [NodeOverride](#nodeoverride).

### NodeOverride

A change to one named node inside an imported mesh.

```jsonc
{
  "color": [float, float, float, float],  // may be absent; Replace the base colour of the node's materials (sRGB RGBA in `0..=1`).
  "node": string,  // required; The node's name in the glTF file.
  "visible": boolean  // may be absent; Show or hide the node.
}
```

### ModulationDef

One parameter of an entity bound to a runtime signal.

```jsonc
{
  "range": [float, float],  // default [1, 1]; `[value at signal 0, value at signal 1]` — a multiplier for multiplicative targets, world units for `offset_y`.
  "signal": SignalSource,  // required; Which runtime signal drives it.
  "smoothing": float,  // default 0; Low-pass time constant in seconds (`0` = raw signal).
  "target": ModulationTarget  // required; Which parameter of the entity is driven.
}
```

Refers to [SignalSource](#signalsource), [ModulationTarget](#modulationtarget).

### SignalSource

A runtime signal in `0..=1`.

```jsonc
// exactly one of these 7 forms (oneOf):
"energy"  // The soundtrack's loudness envelope (`SoundtrackDef::energy`).
"beat"  // `1` on each beat, decaying linearly to `0` at the next (`SoundtrackDef::beat_at`).
"bass"  // Low band level.
"highs"  // High band level.
{ "stem": StemKind }  // A separated stem's envelope; falls back to `energy` when the soundtrack carries no stems.
// A free-running sine, `0..=1`, at `frequency` Hz.
{ "oscillator": {
  "frequency": float  // required; Cycles per second.
} }
{ "constant": float }  // A fixed value — for authoring and previews.
```

Refers to [StemKind](#stemkind).

### StemKind

A source-separated stem (Demucs naming).

```jsonc
string  // one of "drums", "bass", "vocals", "other"
```

### ModulationTarget

The entity parameter a modulation drives.

```jsonc
// exactly one of these 5 forms (oneOf):
"emissive"  // Multiplies the material's emissive color.
"scale"  // Multiplies the entity's scale uniformly.
"light_intensity"  // Multiplies the light's intensity.
"opacity"  // Multiplies the material's alpha.
"offset_y"  // Adds an offset (world units) to the entity's Y position.
```

### Shape

A parametric primitive shape with inline dimensions.

```jsonc
// exactly one of these 12 forms (oneOf):
{ "Cuboid": {
  "x": float,  // default 1
  "y": float,  // default 1
  "z": float  // default 1
} }
{ "Sphere": {
  "radius": float  // default 0.5
} }
{ "Cylinder": {
  "height": float,  // default 1
  "radius": float  // default 0.5
} }
{ "Cone": {
  "height": float,  // default 1
  "radius": float  // default 0.5
} }
{ "Capsule": {
  "half_length": float,  // default 0.5
  "radius": float  // default 0.5
} }
{ "Torus": {
  "major_radius": float,  // default 1
  "minor_radius": float  // default 0.25
} }
{ "Plane": {
  "x": float,  // default 10
  "z": float  // default 10
} }
{ "Pyramid": {
  "base_x": float,  // default 1
  "base_z": float,  // default 1
  "height": float  // default 1
} }
{ "Tetrahedron": {
  "radius": float  // default 1
} }
{ "Icosahedron": {
  "radius": float  // default 1
} }
{ "Wedge": {
  "x": float,  // default 1
  "y": float,  // default 1
  "z": float  // default 1
} }
// A right prism on a regular polygon, `sides` long (spec/world.md "The geometry of the shapes").
{ "Prism": {
  "height": float,  // default 1; Cap to cap along +Y.
  "radius": float,  // default 0.5; The circumradius: centre to any cap vertex.
  "sides": uint8  // default 6; 3 to 8; How many sides, 3 to 8 (6 is a hexagonal prism, 5 a pentagonal one).
} }
```

### WorldTransform

Transform in world space (or parent-relative if parented).

```jsonc
{
  "position": [float, float, float],  // default [0, 0, 0]; Position [x, y, z].
  "rotation_degrees": [float, float, float],  // default [0, 0, 0]; Euler rotation in degrees [pitch, yaw, roll].
  "scale": [float, float, float],  // default [1, 1, 1]; Scale [x, y, z].
  "visible": boolean  // default true; Visibility flag.
}
```

### TriggerDef

One event and the action it runs.

```jsonc
{
  "action": TriggerActionDef,  // required; What the trigger does.
  "cooldown": float,  // may be absent; Seconds before the trigger can fire again.
  "on": TriggerEvent,  // required; The event that fires the trigger.
  "once": boolean,  // Fire at most once.
  "requires_item": string  // may be absent; An item the visitor must hold.
}
```

Refers to [TriggerActionDef](#triggeractiondef), [TriggerEvent](#triggerevent).

### TriggerActionDef

The action a trigger runs on its own entity (or, for `teleport`, on the visitor).

```jsonc
// exactly one of these 8 forms (oneOf):
// Show `text` to the visitor for `seconds`.
{
  "action": "show_text",  // required
  "seconds": float,  // default 4
  "text": string  // required
}
{ "action": "show" }  // Make the entity visible.
{ "action": "hide" }  // Make the entity invisible (it stays in the world and can be shown).
{ "action": "toggle" }  // Flip the entity's visibility.
{ "action": "remove" }  // Remove the entity from the running world (a saved world keeps it).
// Move a transform property (`position`, `rotation` in XYZ Euler degrees, or `scale`; one number scales uniformly) from its current value to `to`, linearly over `duration` seconds.
{
  "action": "animate",  // required
  "duration": float,  // default 1
  "property": string,  // default "position"
  "to": [float]  // default []
}
// Move the visitor to `destination`.
{
  "action": "teleport",  // required
  "destination": [float, float, float]  // required
}
// An action the host app defines (Gen: `add_score`, `play_sound`, `set_state`, `spawn`), with its arguments.
{
  "action": "host",  // required
  "args": { … },  // any members
  "name": string  // required
}
```

### TriggerEvent

The event that fires a trigger.

```jsonc
// exactly one of these 7 forms (oneOf):
{ "event": "start" }  // Once, when the world starts.
// The visitor clicks (or uses) the entity from at most `max_distance` away, measured to the entity's origin.
{
  "event": "click",  // required
  "max_distance": float,  // default 5
  "prompt": string  // may be absent; Hint shown while the entity is in reach ("Open").
}
// The visitor is within `radius` of the entity's origin; fires again every `cooldown` while they stay.
{
  "event": "proximity",  // required
  "radius": float  // default 5
}
// The visitor enters the entity's area.
{
  "event": "area_enter",  // required
  "volume": TriggerVolume  // may be absent
}
// The visitor leaves the entity's area.
{
  "event": "area_exit",  // required
  "volume": TriggerVolume  // may be absent
}
// A body starts overlapping a sphere of `radius` around the entity.
{
  "event": "collision",  // required
  "radius": float  // default 3
}
// Every `interval` seconds.
{
  "event": "timer",  // required
  "interval": float  // required
}
```

Refers to [TriggerVolume](#triggervolume).

### TriggerVolume

A trigger area, in the entity's own frame.

```jsonc
// exactly one of these 2 forms (oneOf):
// A box centred on the entity's origin.
{
  "shape": "box",  // required
  "half_extents": [float, float, float]  // required
}
// A sphere centred on the entity's origin.
{
  "shape": "sphere",  // required
  "radius": float  // required
}
```

### SemanticCategory

Semantic category for a creation (aids LLM reasoning and search).

```jsonc
// exactly one of these 2 forms (oneOf):
string  // one of "building", "vegetation", "furniture", "vehicle", "character", "terrain", "decoration", "light", "audio"
{ "custom": string }
```

### EnvironmentDef

Environment settings.

```jsonc
{
  "ambient_color": [float, float, float, float],  // may be absent; Ambient light color, sRGB-encoded RGBA in `0..=1`.
  "ambient_intensity": float,  // may be absent; Ambient light brightness in Bevy's `GlobalAmbientLight` units (default 80; the web viewer scales it with `AMBIENT_SCALE`).
  "background_color": [float, float, float, float],  // may be absent; Background/sky color, sRGB-encoded RGBA in `0..=1`.
  "extra": { … },  // default {}; any members; Extension fields (`ext-*`), namespaced and must-ignored: what a reader doesn't understand rides along unchanged (the physics extension's gravity lives here today).
  "fog_color": [float, float, float, float],  // may be absent; Fog color, sRGB-encoded RGBA in `0..=1`; the background color when unset.
  "fog_density": float  // may be absent; Exponential fog density (0.0 = no fog).
}
```

### WorldMeta

World metadata.

```jsonc
{
  "compliance": ComplianceMeta,  // may be absent; Compliance metadata for distribution and regulatory classification.
  "description": string,  // may be absent; Human-readable description.
  "ext-provenance": any,  // LLM lineage, under the `ext-provenance` extension's namespace — the one extension the core types carry, because generation tools were already writing these fields and must not silently lose them in the move.
  "extra": { … },  // default {}; any members; Extension fields (`ext-*`) other than `ext-provenance`, which is the typed field above and never held here: namespaced and must-ignored, what a reader doesn't understand rides along unchanged.
  "name": string,  // required; World name (used as skill name / directory name).
  "source": string,  // may be absent; Generation source: "interactive", "headless", "experiment", "mcp".
  "style_ref": string,  // may be absent; Style name from memory (if applied).
  "tags": [string],  // may be absent; Free-form style tags for gallery filtering.
  "time_of_day": float,  // may be absent; Time of day (0.0-24.0, for lighting presets).
  "variation": [string, string],  // may be absent; Variation axis and value (e.g., ("lighting", "sunset")).
  "variation_group": string  // may be absent; If part of a variation experiment, the group ID.
}
```

Refers to [ComplianceMeta](#compliancemeta).

### ComplianceMeta

Regulatory and distribution compliance metadata.

```jsonc
{
  "eu_ai_act_risk_level": string,  // default "minimal"; EU AI Act risk-level classification.
  "generation_method": string,  // default "code-generation"; How the output was produced: "code-generation" (LLM writes scene code compiled by the engine) vs "asset-generation" (LLM directly produces binary mesh/texture data).
  "generation_tool": string,  // default "LocalGPT Gen"; Tool name and version that produced this world (e.g. "LocalGPT Gen v0.3.5").
  "human_modifiable": boolean,  // default true; Whether the output can be meaningfully edited by a human.
  "no_gen_ai_compatible": boolean,  // default true; "No Gen AI" seal compatibility flag.
  "steam_code_tool_exempt": boolean  // default true; Steam "code tool" exemption flag.
}
```

### SoundtrackDef

The soundtrack and the analysis it was performed from.

```jsonc
{
  "artist": string,  // may be absent; Artist, for display.
  "beat_offset": float,  // default 0; Time of the first beat in seconds.
  "bpm": float,  // default 0; Beats per minute; `0` means no reliable beat grid.
  "duration": float,  // default 0; Track length in seconds.
  "energy": [float],  // Loudness envelope, one value per second, normalized to `0..=1`.
  "license": string,  // may be absent; License of the audio (an SPDX id such as `CC0-1.0`, or free text).
  "path": string,  // may be absent; Audio file relative to the world's `assets/` directory.
  "sections": [float],  // Section boundaries as fractions of `duration` in `0..=1`, ascending, starting with `0`.
  "stems": StemCurves,  // may be absent; Per-stem envelopes aligned to `energy`, when the track was separated.
  "title": string  // may be absent; Track title, for display.
}
```

Refers to [StemCurves](#stemcurves).

### StemCurves

Per-second stem envelopes (`0..=1`), aligned to `SoundtrackDef::energy`.

```jsonc
{
  "bass": [float],
  "drums": [float],
  "other": [float],
  "vocals": [float]
}
```

### TourDef

A guided tour — a named, ordered sequence of waypoints through the world.

```jsonc
{
  "autostart": boolean,  // default false; If true, this tour starts automatically when the world is loaded.
  "description": string,  // may be absent; Brief description of the tour.
  "loop_tour": boolean,  // default false; If true, the tour loops back to the first waypoint after the last.
  "mode": TourMode,  // default "walk"; Movement mode between waypoints.
  "name": string,  // required; Human-readable tour name (e.g., "grand_tour", "scenic_overlook").
  "pov": PointOfView,  // may be absent; Optional PoV override for this tour (falls back to avatar default).
  "speed": float,  // default 3; Movement speed between waypoints (units/sec).
  "waypoints": [TourWaypoint]  // required; Ordered stops along the tour.
}
```

Refers to [TourMode](#tourmode), [PointOfView](#pointofview), [TourWaypoint](#tourwaypoint).

### TourMode

How the camera/avatar moves between tour waypoints.

```jsonc
// exactly one of these 3 forms (oneOf):
"walk"  // Ground-level movement respecting gravity / terrain.
"fly"  // Free-flying camera interpolation.
"teleport"  // Instant teleport between waypoints (cut, no interpolation).
```

### TourWaypoint

A single stop along a guided tour.

```jsonc
{
  "description": string,  // may be absent; Narrative text shown to the user at this stop.
  "look_at": [float, float, float],  // required; Where the camera looks at this stop.
  "pause_duration": float,  // default 0; How long to pause at this waypoint (seconds) before moving on.
  "position": [float, float, float]  // required; Camera / avatar position at this stop.
}
```

## The state document

`state.json`, from [`state.schema.json`](../schema/state.schema.json).

### StateDocument

The typed state document (state.json): what a world's game state is and its initial values — score, inventory, quests, flags.

```jsonc
{  // no other members
  "format_version": 1,  // required; The state document's own version.
  "fields": {  // required; The declared fields, keyed by dotted name.
    "<key>": {  // no other members
      "type": string,  // required; one of "int", "float", "bool", "string", "map", "list", "json"; The field's type.
      "initial": any  // The field's initial value; absent means null (or the empty map, for map fields).
    }
  }
}
```

## Extensions

An extension rides under its namespaced key, `ext-<name>`, the name
of its schema file. Its sections start at the definitions nothing
else in that file refers to.

### ext-atmosphere

The ext-atmosphere extension, version 0.1 (experimental): the sky's label and colours, the hour and how it moves, values by hour, and a sun that can follow the hour.

From [`ext-atmosphere.schema.json`](../schema/extensions/ext-atmosphere.schema.json).

#### EntityBlock (ext-atmosphere)

What an entity carries under 'ext-atmosphere': the sun block, on a directional light only.

```jsonc
LightBlock
```

Refers to [LightBlock](#lightblock-ext-atmosphere).

#### LightBlock (ext-atmosphere)

A light entity's ext-atmosphere block.

```jsonc
{  // no other members
  "sun": Sun
}
```

Refers to [Sun](#sun-ext-atmosphere).

#### Sun (ext-atmosphere)

The sun block, on a directional light.

```jsonc
{  // no other members
  "illuminance": number,  // required; ≥ 0; The sun's brightness, lux, 0 or more.
  "color": Color,  // The sun's colour; absent, the light's own colour stands.
  "altitude_deg": Degrees90,  // Fixed form: degrees above the horizon, in -90..=90.
  "azimuth_deg": number,  // Fixed form: degrees clockwise from north seen from above.
  "latitude_deg": Degrees90,  // default 0; Hour form: degrees, north positive, in -90..=90.
  "declination_deg": Degrees90  // default 0; Hour form: the sun's angle north of the sky's equator, degrees in -90..=90; 0 at an equinox.
}
```

Rules among its members:

- The fixed form: both angles, and neither of the hour form's fields.
- The hour form: latitude_deg is required.

Refers to [Color](#color-ext-atmosphere), [Degrees90](#degrees90-ext-atmosphere).

#### Color (ext-atmosphere)

sRGB-encoded RGBA, four components in 0..=1, as the core's colours.

```jsonc
[number, number, number, number]  // each 0 to 1
```

#### Degrees90 (ext-atmosphere)

```jsonc
number  // -90 to 90
```

#### EnvironmentBlock (ext-atmosphere)

What the environment carries under 'ext-atmosphere'.

```jsonc
Environment
```

Refers to [Environment](#environment-ext-atmosphere).

#### Environment (ext-atmosphere)

The environment's ext-atmosphere block.

```jsonc
{  // no other members
  "sky": Sky,
  "time_of_day": TimeOfDay,
  "keys": [Key]  // Values by hour, strictly increasing by hour (which this schema cannot check).
}
```

Rules among its members:

- `keys` needs `time_of_day`.
- With a horizon_color on the sky, no key carries background_color.
- With a horizon_color on any key, no key carries background_color.

Refers to [Sky](#sky-ext-atmosphere), [TimeOfDay](#timeofday-ext-atmosphere), [Key](#key-ext-atmosphere).

#### Sky (ext-atmosphere)

The sky's label and its two stops, both optional and keyable.

```jsonc
{  // no other members
  "preset": string,  // The name of the tool choice that produced these values, free text.
  "zenith_color": Color,  // The sky's upper stop.
  "horizon_color": Color  // The sky's lower stop.
}
```

Refers to [Color](#color-ext-atmosphere).

#### TimeOfDay (ext-atmosphere)

The time_of_day block: hour(t) = wrap(start_hour + rate * t / 3600), t the seconds of folded time since load, wrap(x) = x - 24 * floor(x / 24) with a result of 24 read as 0.

```jsonc
{  // no other members
  "start_hour": number,  // required; default 12; 0 to 24; The hour at t = 0, in 0..=24; 24 reads as 0.
  "rate": number  // default 0; Hours of the day per hour of folded time: 0 stands still, 1 is real time, 60 is a 24-minute day, negative runs backwards.
}
```

#### Key (ext-atmosphere)

Values at one hour.

```jsonc
{  // no other members
  "hour": number,  // required; ≥ 0; < 24; The hour the key's values hold at, in 0..24 (24 excluded).
  "background_color": Color,  // Keys the core background_color; refused while the sky or a key carries horizon_color.
  "zenith_color": Color,  // Keys the sky's upper stop.
  "horizon_color": Color,  // Keys the sky's lower stop.
  "ambient_color": Color,  // Keys the core ambient_color.
  "ambient_intensity": number,  // Keys the core ambient_intensity, in its units.
  "fog_color": Color,  // Keys the core fog_color.
  "fog_density": number,  // Keys the core fog_density, in its meaning.
  "sun_illuminance": number,  // ≥ 0; Replaces the sun block's illuminance by hour; lux, 0 or more.
  "sun_color": Color  // Replaces the sun block's color by hour.
}
```

Refers to [Color](#color-ext-atmosphere).

### ext-cast

The ext-cast extension, version 0.1 (proposed): text records on an entity — a role, a prominence, a list of traits and the entity's relationships to other entities.

From [`ext-cast.schema.json`](../schema/extensions/ext-cast.schema.json).

#### EntityBlock (ext-cast)

What an entity carries under 'ext-cast'.

```jsonc
Cast
```

Refers to [Cast](#cast-ext-cast).

#### Cast (ext-cast)

The ext-cast block, version 0.1.

```jsonc
{  // no other members
  "role": string,  // What the entity is in the world, a phrase, plain text in one language.
  "prominence": string,  // one of "lead", "supporting", "background"; How much it matters to the piece: lead, supporting or background.
  "traits": [string],  // default []; Short traits a tool lists and filters by, each plain text in one language.
  "relationships": [Relationship]  // default []; Links to other entities, directed, each with a free-text kind.
}
```

Refers to [Relationship](#relationship-ext-cast).

#### Relationship (ext-cast)

One directed link: what this entity is to another, or how it stands toward it.

```jsonc
{  // no other members
  "to": integer (≥ 0) | string (at least 1 character),  // required; entity reference: a name is accepted at intake, an id once saved; The other entity, never the entity itself — an entity reference: the id in a document, a name at intake (bound at ingestion, rewritten at merge, like `parent`).
  "kind": string,  // required; What this entity is to it, or how it stands toward it: free text, plain text in one language.
  "note": string  // Anything more, plain text in one language.
}
```

### ext-cinematography

The ext-cinematography extension, version 0.4 (experimental).

From [`ext-cinematography.schema.json`](../schema/extensions/ext-cinematography.schema.json).

#### EntityBlock (ext-cinematography)

An entity's cinematography block: a camera, shot, and/or entity-local track.

```jsonc
{  // at least 1 member; no other members
  "camera": CameraComponent,  // A filmback and lens.
  "shot": ShotComponent,  // A setup in the shot list.
  "track": Track  // One entity-local timed TRS track.
}
```

Refers to [CameraComponent](#cameracomponent-ext-cinematography), [ShotComponent](#shotcomponent-ext-cinematography), [Track](#track-ext-cinematography).

#### CameraComponent (ext-cinematography)

One entity's `ext-cinematography.camera` component, parsed from `WorldEntity::extra` with every default applied.

```jsonc
{  // no other members
  "aim": [double, double, double],  // Look at this world point, +Y up; absent looks down the entity's −Z (the glTF / three.js / Bevy convention): local in 0.4, and composed through its parents' rotations, as its origin is, as proposed for 0.5 (spec/rfcs/camera-parents.md).
  "aim_entity": integer (≥ 0) | string (at least 1 character),  // entity reference: a name is accepted at intake, an id once saved; Look at this entity's origin, over `aim`, while it exists — an entity reference: the id in a document, a name at intake (bound at ingestion, rewritten at merge, like `parent`).
  "aspect_ratio": number,  // > 0; Crop to this frame aspect (w/h); absent keeps the desqueezed sensor's.
  "f_stop": number,  // > 0; The f-stop.
  "focal_length_mm": number,  // default 35; > 0; The lens, mm.
  "focus_distance_m": number,  // > 0; Focus distance, m.
  "focus_entity": integer (≥ 0) | string (at least 1 character),  // entity reference: a name is accepted at intake, an id once saved; Focus on this entity: the focus distance is the distance to its origin, over `focus_distance_m`, while it exists.
  "sensor_mm": [number, number],  // default [24.89, 18.66]; each > 0; Sensor (filmback) `[w, h]`, mm.
  "squeeze": number  // default 1; > 0; Anamorphic desqueeze.
}
```

#### ShotComponent (ext-cinematography)

An entity's shot component, as declared on the clock.

```jsonc
{  // no other members
  "description": string,  // What the setup is, free text.
  "in_s": double,  // Setup start in seconds; must not exceed `out_s`.
  "order": int64,  // Shot list sort key; ties break by entity id.
  "out_s": double,  // Setup end in seconds.
  "scene": string,  // Scene slug, free text.
  "size": string  // Shot size, free text.
}
```

#### Track (ext-cinematography)

One entity-local timed translation/rotation/scale track.

```jsonc
{  // no other members
  "channels": TrackChannels,  // required; At least one nonempty channel, with strictly increasing key times.
  "clip": TrackClip,  // Explicit inclusive clip; absent uses the minimum and maximum key times.
  "post": Extrapolation,  // default "hold"; Evaluation strictly after the clip.
  "pre": Extrapolation  // default "hold"; Evaluation strictly before the clip.
}
```

Refers to [TrackChannels](#trackchannels-ext-cinematography), [TrackClip](#trackclip-ext-cinematography), [Extrapolation](#extrapolation-ext-cinematography).

#### TrackChannels (ext-cinematography)

The three independent channels.

```jsonc
{  // at least 1 member; no other members
  "rotation": [TrackKey],  // at least 1 item; Intrinsic XYZ Euler degrees, interpolated without angle wrapping.
  "scale": [TrackKey],  // at least 1 item; Component-wise scale, including zero and negative values.
  "translation": [TrackKey]  // at least 1 item; Parent-local translation in world units/metres.
}
```

Refers to [TrackKey](#trackkey-ext-cinematography).

#### TrackKey (ext-cinematography)

One vec3 key.

```jsonc
{  // no other members
  "easing": Easing,  // default "linear"; Interval easing; linear by default and ignored by `step`.
  "interpolation": Interpolation,  // default "linear"; Interval interpolation; linear by default.
  "time_s": double,  // required; Finite key time in seconds.
  "value": [double, double, double]  // required; Translation, intrinsic XYZ Euler degrees, or component-wise scale.
}
```

Refers to [Easing](#easing-ext-cinematography), [Interpolation](#interpolation-ext-cinematography).

#### Easing (ext-cinematography)

Easing applied to a linear interval's normalized time.

```jsonc
// exactly one of these 4 forms (oneOf):
"linear"  // No easing.
"ease_in"  // `u²`.
"ease_out"  // `1 - (1-u)²`.
"ease_in_out"  // Quadratic acceleration and deceleration.
```

#### Interpolation (ext-cinematography)

Interpolation from one key to the next.

```jsonc
// exactly one of these 2 forms (oneOf):
"linear"  // Component-wise linear interpolation, after easing.
"step"  // Hold the interval's first value until its next key.
```

#### TrackClip (ext-cinematography)

A track's explicit time clip, in seconds.

```jsonc
{  // no other members
  "end_s": double,  // required; Inclusive clip end; must not precede `start_s`.
  "start_s": double  // required; Inclusive clip start.
}
```

#### Extrapolation (ext-cinematography)

Evaluation outside the clip.

```jsonc
// exactly one of these 3 forms (oneOf):
"hold"  // Clamp to the clip endpoint.
"base"  // Return the entity's authored local transform, skipping every channel.
"loop"  // Repeat the clip with Euclidean time wrapping.
```

### ext-crowd

The ext-crowd extension, version 0.1 (experimental): a crowd on an entity of its own — a head count, an activity, and an area or a route the members fill.

From [`ext-crowd.schema.json`](../schema/extensions/ext-crowd.schema.json).

#### EntityBlock (ext-crowd)

What an entity carries under 'ext-crowd'.

```jsonc
Crowd
```

Refers to [Crowd](#crowd-ext-crowd).

#### Crowd (ext-crowd)

The ext-crowd block.

```jsonc
{  // no other members
  "count": integer,  // required; 1 to 4096; How many members, 1 to 4096.
  "activity": string,  // What the members are doing, plain text in one language.
  "area": Area,
  "route": Route,
  "facing": string,  // default "random"; one of "random", "inward", "outward"; Area only: how members face.
  "seed": integer,  // required; default 0; 0 to 9007199254740991; The generator's seed, an integer in 0..=2^53-1: PCG32 as ext-npc pins it, count + 1 draws.
  "follows_ground": boolean,  // default false; As ext-npc's, per member.
  "ground_offset": number  // default 0; As ext-npc's, metres.
}
```

Rules among its members:

- Exactly one of area and route.
- A route faces along itself: no facing beside a route.

Refers to [Area](#area-ext-crowd), [Route](#route-ext-crowd).

#### Area (ext-crowd)

The members fill an ellipse on Vogel's sunflower spiral: member i of count at radius fraction rho = sqrt((i + 0.5) / count) and angle theta = i * gamma + 2 pi * u0, gamma = pi (3 - sqrt 5); position [rx * rho * sin theta, 0, rz * rho * cos theta].

```jsonc
{  // no other members
  "radii": [number, number]  // required; each ≥ 0; [rx, rz], metres, each 0 or more: rx multiplies the X component, rz the Z.
}
```

#### Route (ext-crowd)

The members stand or flow along a polyline: L is the sum of the segments' lengths, each sqrt(x^2 + y^2 + z^2) in double precision as the core measures a length; member i's arc length s = L * (i + u0) / count + speed * t, folded into [0, L) (a finite result that rounding leaves outside it taken as 0), offset across the route by (u_{i+1} - 0.5) * width.

```jsonc
{  // no other members
  "points": [Point],  // default []; The polyline.
  "closed": boolean,  // default false; Whether the route also runs from the last point back to the first.
  "width": number,  // default 0; ≥ 0; How far across the route the members spread, metres, 0 or more.
  "speed": number  // default 0; Metres a second along the route: 0 stands, negative runs the route backwards and turns every member round.
}
```

Refers to [Point](#point-ext-crowd).

#### Point (ext-crowd)

[x, y, z], metres, in the crowd entity's frame.

```jsonc
[number, number, number]
```

### ext-generator

The ext-generator extension, version 0.1 (proposed): the run that made a part of the world, on the entity the part hangs from — which generator, its version, the seed, the parameters and the program it ran, the entities it made, the digest of what it made, and the things an earlier run made that stayed because a hand had changed them.

From [`ext-generator.schema.json`](../schema/extensions/ext-generator.schema.json).

#### EntityBlock (ext-generator)

What an entity carries under 'ext-generator'.

```jsonc
Run
```

Refers to [Run](#run-ext-generator).

#### Run (ext-generator)

The ext-generator block, version 0.1.

```jsonc
{  // no other members
  "generator": string,  // required; at least 1 character; The generator's name, an opaque string compared byte for byte.
  "version": integer,  // required; ≥ 1; The generator's version, as its publisher numbers it.
  "module_sha256": string,  // pattern ^[0-9a-f]{64}$; The digest of the WebAssembly module that is this version of the generator, by the page's contract.
  "seed": integer,  // required; 0 to 9007199254740991; The number the run started from, an integer in 0..=2^53-1, drawn or chosen.
  "params": { … },  // default {}; any members; The generator's settings, in the shape it defines.
  "program": string,  // The program the run executed, as text in the language this version of the generator defines, at most 65536 bytes of UTF-8.
  "prefix": string,  // default ""; Put before every made name when the run was placed, so that two parts do not share names: 'hamlet/'.
  "made": [integer (≥ 0) | string (at least 1 character)],  // required; each may be null; entity reference: a name is accepted at intake, an id once saved; The entities the run made, in the order the made world lists them: an entity reference each (the id in a document, a name at intake; bound at ingestion, rewritten at merge, like `parent`), or null where the thing was removed since and stays removed.
  "made_sha256": string,  // required; pattern ^[0-9a-f]{64}$; The digest of the made world's canonical text: 64 lowercase hexadecimal characters.
  "kept": [integer (≥ 0) | string (at least 1 character)]  // default []; entity reference: a name is accepted at intake, an id once saved; Orphans: entities an earlier run made and this one does not, which stayed because a hand had changed them or built on them, with everything the run had put under them.
}
```

### ext-h3

The ext-h3 extension, version 0.1 (proposed): where an entity sits on a globe, as an H3 cell and an integer-only transform in that cell's frame, beside the core transform a reader without the extension draws.

From [`ext-h3.schema.json`](../schema/extensions/ext-h3.schema.json).

#### EntityBlock (ext-h3)

What an entity carries under 'ext-h3'.

```jsonc
Placement
```

Refers to [Placement](#placement-ext-h3).

#### Placement (ext-h3)

An entity's ext-h3 block: its cell, and its transform relative to the cell's centre in the cell's own frame (+X east, +Y up, +Z south), as integers.

```jsonc
{  // no other members
  "cell": Cell,  // required
  "resolution": Resolution,  // required
  "body": Body,
  "translation": Int3,  // default [0, 0, 0]; Hundredths of the mean edge length of a cell at `resolution` (H3 4's getHexagonEdgeLengthAvgM: 0.584169 m at 15, so one unit is 5.84169 mm), along the cell frame's east, up and south.
  "rotation": [integer, integer, integer],  // default [0, 0, 0]; each -18000 to 18000; Hundredths of a degree, intrinsic XYZ Euler like the core's rotation_degrees; each in -18000..=18000.
  "scale": Int3  // default [0, 0, 0]; Log2 fixed point per axis: round(log2(factor) * 1024).
}
```

Refers to [Cell](#cell-ext-h3), [Resolution](#resolution-ext-h3), [Body](#body-ext-h3), [Int3](#int3-ext-h3).

#### Cell (ext-h3)

An H3 cell index, as H3's 15-digit lowercase hexadecimal string.

```jsonc
string  // pattern ^[0-9a-f]{15}$
```

#### Resolution (ext-h3)

The cell's H3 resolution, 0 to 15.

```jsonc
integer  // 0 to 15
```

#### Body (ext-h3)

The body the grid is laid on.

```jsonc
string  // default "earth"; pattern ^[a-z][a-z0-9-]*$
```

#### Int3 (ext-h3)

```jsonc
[integer, integer, integer]
```

#### EnvironmentBlock (ext-h3)

What the environment carries under 'ext-h3'.

```jsonc
Frame
```

Refers to [Frame](#frame-ext-h3).

#### Frame (ext-h3)

The environment's ext-h3 block: the package's local frame.

```jsonc
{  // no other members
  "cell": Cell,  // required
  "resolution": Resolution,  // required
  "body": Body
}
```

Refers to [Cell](#cell-ext-h3), [Resolution](#resolution-ext-h3), [Body](#body-ext-h3).

### ext-physics

The ext-physics extension, version 0.1 (experimental).

From [`ext-physics.schema.json`](../schema/extensions/ext-physics.schema.json).

#### BodyComponent (ext-physics)

An entity's ext-physics component: what the body is, never how it moves.

```jsonc
{  // no other members
  "body": string,  // required; one of "static", "kinematic", "dynamic"
  "mass": number,  // default 1; > 0
  "collider": Collider,  // default "shape"
  "restitution": number,  // default 0.5; 0 to 1
  "friction": number,  // default 0.5; 0 to 1
  "gravity_scale": number,  // default 1
  "linear_damping": number  // default 0; ≥ 0
}
```

Refers to [Collider](#collider-ext-physics).

#### Collider (ext-physics)

The collision volume: derived from the entity's parametric shape, or an explicit primitive.

```jsonc
// any of these 2 forms (anyOf):
"shape"
{  // exactly 1 member; no other members
  "sphere": number,  // > 0
  "cuboid": [number, number, number]  // each > 0
}
```

#### EnvironmentBlock (ext-physics)

The environment's ext-physics block.

```jsonc
{  // no other members
  "gravity": [number, number, number]  // default [0, -9.81, 0]
}
```

#### TrajectoryOp (ext-physics)

The extension's op kind: sampled transforms of dynamic bodies.

```jsonc
{  // no other members
  "t_s": [number],  // required; at least 1 item; each ≥ 0
  "bodies": {  // required; at least 1 member
    "<key>": [[number, number, number]]
  }
}
```
