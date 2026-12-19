# RFC: A camera turns with its parents

**Status:** proposed (2026-12-04), for ext-cinematography 0.5, together
with the cameras' −Z of [rfcs/motion-behaviors.md](motion-behaviors.md)
(its decision 6). The proposed normative text is in
[the cinematography extension](../extensions/cinematography.md), marked
"Proposed for version 0.5 … not part of 0.4" beside the motion rule's
paragraph, so the 0.4 page stays true for 0.4.
[`conformance/outcomes/cinematography-parents.json`](../../conformance/outcomes/cinematography-parents.json)
and
[`conformance/outcomes/cinematography-parents-tracks.json`](../../conformance/outcomes/cinematography-parents-tracks.json)
pin it. The maintainer decided all five decisions on 2026-12-04 — the
rule, its version, and the three points first offered to confirm — and
the alternatives and their costs stay below as the record. The page and its cases merge marked
"proposed", and the status stays so until the two implementers sign
off, as stated under "Landing condition".

## The problem

The extension composes a camera's **origin** through its parents — the
document's TRS hierarchy, `p = P + R·(S ⊙ p)` up the chain ("Derived
values") — but takes its **orientation** from its own `rotation_degrees`
alone: with no aim, "it looks down the entity's local −Z". So a camera
under a turned parent stands where the parent carries it and looks where
it would look if the parent had not turned.

Every reference does exactly that today: Rust's `view_in` stands the
camera at `world_origin` and turns `[0, 0, −1]` by the camera's own
rotation; JS `viewOf`, Python `view_of` and Swift `viewOf`, given a
world, do the same in a still document. A rig keyed to `[0, 30, 0]`
with a child camera tilted `[−5, 0, 0]` gives the camera the forward
`[0, −0.0871557, −0.9961947]`: the tilt, without the pan.

That breaks what the page already says. "A crane is a parent" (its
"The contract, in three rules", rule 1): a camera on a crane arm that swings does not swing
its view. It breaks the way a camera move is recorded too. A real move
is a camera on a dolly with a fluid head: the dolly carries the
position and the pan, the head the tilt and the roll. Stored that way —
a top-level rig whose track keys translation and pan `[0, ψ, 0]`, the
camera its child keying `[θ, 0, ρ]` — the composed rotation
`Ry(ψ)·Rx(θ)·Rz(ρ)` is singular only looking straight up or down, as a
real head is. Keying the whole rotation on the camera instead puts the
intrinsic XYZ convention's singular point at a yaw of ±90°, a quarter
pan, the commonest move there is. The rig is the natural form, and it
draws wrongly today.

It also leaves the motion rule half done. A core `look_at` writes "the
parents' posed world rotation undone, times …" ([the world
document](../world.md), "The motion behaviors"), so that the entity
faces its target in the world. A camera pointed by a `LookAt`, under a
turned parent, has that rotation — and its view, taken from the local
rotation alone, does not face the target: the parents' rotation that
the behavior undid is never put back.

Renderers already disagree with the evaluators. A renderer that draws
the camera's body through its engine's hierarchy (Bevy's
`GlobalTransform`, three.js's `matrixWorld`) turns the body with a rig
while the look-through, which comes from the evaluator, does not.

## The proposal

An unaimed camera — no living `aim_entity` and no `aim` — looks down its
own −Z composed through the rotations of its parents, from the root
down, as its origin is composed through them:

```
forward = R_root · … · R_parent · R_camera · [0, 0, −1]
right   = R_root · … · R_parent · R_camera · [1, 0, 0]
up      = R_root · … · R_parent · R_camera · [0, 1, 0]
```

each `R` the intrinsic XYZ rotation (`R = Rx·Ry·Rz`) of that entity's
rotation as step 4 of "Exact track evaluation" samples and poses it at
`t` (its `rotation_degrees` in a still document), as the origin's
parents already are ("Exact track evaluation",
step 5). A parent the world does not hold ends the chain, as it ends
the origin's.

Orientation takes the parents' rotations only. Scale, including a
negative or non-uniform scale, moves the origin as core composition
says, and never turns, skews or mirrors the view.

An aimed camera is unchanged. The precedence stays the 0.3 one: living
aim entity, else aim point, else the composed −Z.

The sentences, in [the extension](../extensions/cinematography.md):

| Where | 0.4 (stays) | Proposed for 0.5 |
|---|---|---|
| the `aim` row | "else it looks down the entity's local −Z (the glTF / three.js / Bevy convention)" | "else it looks down its own −Z composed through its parents' rotations, as its origin is" |
| the `aim_entity` row | "… leaves `aim`, then the rotation" | "… then the rotation composed through the parents" |
| the defaults | "`"camera": {}` is a 35 mm lens on Super 35 looking down the entity's local −Z" | "… looking down its −Z, composed through its parents" |
| the motion rule's paragraph | "turns its local −Z" | unchanged words, plus: "the −Z so turned is then carried by the parents, as every view is" |
| "Exact track evaluation", step 5 | "… else local −Z; … Keyed camera rotation matters only when aim does not override it." | "… else the camera's −Z composed through the rotations of its parents, each sampled at `t`; … keyed rotation of the camera or of any parent matters only when aim does not override it" |
| "Derived values", the aim point | "else none (the camera looks down its local −Z)" | "else none (the camera looks down its −Z composed through its parents)" |
| "Derived values", new | — | "Orientation takes the parents' rotations only. Scale, including a negative or non-uniform scale, moves the origin as core composition says, and never turns, skews or mirrors the view." |

Each sits on the page beside the 0.4 text it would replace, marked
proposed, the way the motion rule's paragraph does; the rule itself is a
paragraph of its own after the motion rule's, stated with MUST and MUST
NOT. The words "turns its local −Z" stay where they are: in the motion
rule's paragraph on the extension page, and in the descriptions of
`conformance/cinematography-motion.json`, its outcomes and
`conformance/motion.json`. There "local" names the axis the behavior
turns, which the parents then carry.

The RFC pages that say "local −Z" —
[rfcs/ext-cinematography.md](ext-cinematography.md) and
[rfcs/motion-behaviors.md](motion-behaviors.md) — are history, and stay.

## Decisions

### Decided (2026-12-04)

All five were decided by the maintainer on 2026-12-04: the rule and its
version first, then the three points first offered to confirm, each as
written.

1. **The rule.** An unaimed camera's view turns with its parents, as its
   position already moves with them.

   - *Alternative: keep the local −Z* (no change). No format change, no
     sign-off, no releases. Its cost: a camera move cannot be stored as
     a rig. A producer storing a take as a rig has to aim the camera at
     a look target hung under the rig at local `[0, 0, −1]` — two more
     entities per camera, a naming rule only that producer knows, and
     no roll, since an aim is always +Y up; or key the whole rotation
     on the camera and meet the singular point at a quarter pan. A
     camera on a crane keeps looking where it did before the crane
     moved, and a `LookAt` camera under a turned parent keeps drawing
     with the wrong axis.

   **Decided (2026-12-04):** the maintainer took the rule.

2. **The version.** The rule joins ext-cinematography's proposed 0.5,
   with the cameras' −Z of the motion behaviors. The two rules are one
   subject, how a camera's direction follows what turns it, and they
   depend on each other: a camera pointed by `LookAt` under a turned
   parent is drawn rightly only when its view composes the parents'
   rotations (above, "The problem").

   - *Alternative: a version of its own.* 0.5 is this rule alone and the
     motion rule moves to 0.6. It would not wait on the motion RFC's
     sign-offs. Its cost: every text that says "proposed for 0.5" is
     renamed — the extension page in three places, the registry's note,
     the motion RFC, the comments of
     `conformance/outcomes/cinematography-motion.json`, and the npm
     0.4.0 release, whose notes already ship "a camera turns its -Z
     (proposed for ext-cinematography 0.5)"; there are two version steps
     and two rounds of releases instead of one; and between them a
     camera aimed by `LookAt` under a turned parent is drawn with the
     wrong axis.

   **Decided (2026-12-04):** one 0.5, carrying both rules, stepped once
   when both RFCs land.

3. **Orientation takes the parents' rotations only.** Scale never turns,
   skews or mirrors the view.

   - *Alternative: compose the parents' full TRS* (the engine's world
     matrix, as a drawn body gets it). Under a non-uniform scale the
     axes skew: `forward` is no longer perpendicular to `up`, and the
     pinhole projection (`project`) has no frame to project into. Under
     a negative scale the frame mirrors: `right` is no longer
     `forward × up`, and the picture is drawn left-handed. Neither is a
     physical camera.
   - *Alternative: compose the full TRS, then re-orthonormalize* (a
     polar decomposition, or Gram–Schmidt from `forward`). It keeps a
     frame, but which frame depends on the method, a negative scale
     still has to be ruled on separately, and every binding would carry
     the same numerics for a case no producer has asked for.
   - *Cost of the rule as proposed:* under a scaled parent the drawn
     body (an engine's `GlobalTransform`) skews or mirrors while the
     view does not, so body and view agree everywhere except there.
     `conformance/cinematography-parents.json` pins it under a mirrored
     and a stretched parent.

   **Decided (2026-12-04):** orientation takes the parents' rotations
   only; scale never turns, skews or mirrors the view.

4. **An aimed camera is unchanged.** `aim_entity` and `aim` name a world
   point, and the view looks at it with +Y up, whatever the parents.

   - *Alternative: carry the parents' rotation into an aimed view*
     (the aim fixes `forward`, and the parents' composed rotation sets
     the roll about it). A camera on a rolled rig would roll while it
     aims. Its cost: it changes what every aimed camera under a rotated
     parent draws, which is the 0.3 rule the extension already
     registered, and an aim's "+Y up" would no longer be a promise. No
     producer has asked for a rolled aim; one that wants roll keys it
     unaimed, which this RFC makes possible under a rig.

   **Decided (2026-12-04):** an aimed camera is unchanged.

5. **A registered 0.4 case is never changed.** The new cases go in new
   files for 0.5, and nothing is added to `conformance/cinematography.json`,
   `cinematography-tracks.json` or their outcome files
   ([versioning](../versioning.md) rule 5).

   - *Alternative: amend 0.4 in place*, adding the cases to the 0.4
     files and calling the change a clarification. Its cost: an
     implementation that claimed 0.4 by passing the 0.4 cases would
     stop passing them, which rule 5 forbids ("claiming version N of an
     extension means passing its version N cases forever"); and the 0.4
     page states local −Z plainly, so this is a change, not a
     clarification. No existing case changes either way: no camera in
     this repository's `conformance/` or `examples/` has a parent.

   **Decided (2026-12-04):** a registered 0.4 case is never changed; the
   0.4 case files stay untouched.

## What each implementation changes

- **Rust** (`rust/src/cinematography.rs`), the only track evaluator:
  `view_in` turns an unaimed camera's −Z, +X and +Y by its own rotation
  and then each parent's, up to the root, scale left out. On a manifest
  from `sample_world_at` every parent is already sampled at that time,
  so a camera on a tracked rig pans with the rig, and the timed outcome
  runner, which calls `view_in` on the sampled manifest, follows with
  no change of its own. `view_of` has no world, so it has no parents:
  it stays the camera's own rotation, and its doc comment says so.
  Pinned by `view_in_turns_an_unaimed_camera_with_its_parents_rotations_not_their_scale`
  and, in `rust/tests/conformance.rs`, by
  `the_proposed_camera_parents_outcomes_pass_under_the_reference_math`
  and `the_proposed_camera_parents_track_outcomes_pass_under_the_reference_sampler`.
- **JS** (`js/src/cinematography.js`): `viewOf(entity, camera, world)`
  does the same in a still document; without a world it stays the
  entity's own. The reference renderer's shot view (`opts.shot` in
  `js/src/render.js`) calls `viewOf` with the manifest and follows; so
  does the website's viewer, whose `cinematography.js` the site's build
  copies from `js/src/`. Pinned by "viewOf turns an unaimed camera with
  its parents' rotations, never their scale" and "the proposed
  camera-parents outcomes pass under the reference math".
- **Python** (`python/openworldformat/cinematography.py`): `view_of`,
  the same, static. Pinned by
  `test_view_of_turns_an_unaimed_camera_with_its_parents_rotations_never_their_scale`
  and `test_the_proposed_camera_parents_outcomes_pass_under_the_reference_math`.
- **Swift** (`swift/Sources/OpenWorldFormat/Cinematography.swift`):
  `viewOf(_:_:in:)`, the same, static. Pinned by
  `testViewOfTurnsAnUnaimedCameraWithItsParentsRotationsNeverTheirScale`
  and `testTheProposedCameraParentsOutcomesPassUnderTheReferenceMath`.
- **Kotlin**: no camera evaluator, so only its shipped copy of the
  extension schema changes.
- **The schema.** The `aim` description is generated from the Rust doc
  comment on `CameraComponent::aim`; it now says the −Z is local in 0.4
  and composed through the parents as proposed for 0.5. The schema was
  regenerated (`cargo run --example cinematography-schema --features
  schema`) and its four shipped copies refreshed, each held by its drift
  test. Its top description still says version 0.4: the version step
  changes it.

So JS, Python and Swift turn a camera with its parents only in a still
document; a tracked rig is turned in Rust alone, as tracks are.

Outside this repository: LocalGPT's look-through, thumbnails, timed
screenshot and lint all go through the crate's `view_in`, and follow it
with no change of their own once LocalGPT takes the release carrying
it; its world-types takes the `aim` doc comment, as for the motion RFC.
worldwalk draws shots through the Swift package's `viewOf`, and follows
when its resolved package moves to the release carrying it. A renderer
that draws the camera's body through its engine's hierarchy already
turns the body with a rig; after this, body and view agree, except under
a scaled parent (decision 3).

## Conformance

Two pairs, proposed for 0.5 and not cases of 0.3 or 0.4, listed with
the extension's cases when the version steps, as the motion pair is.

[`conformance/cinematography-parents.json`](../../conformance/cinematography-parents.json)
and its outcomes, in the static kinds every camera evaluator already
runs — `centred` and `out_of_frame` — so each of the four runs it. Each
camera is `"camera": {}`: 35 mm on Super 35, horizontal half-field
`atan(24.89/70) = 19.574°`. Each marker has no shape and stands 4 m
down the forward of one rule, so it is centred exactly under that rule.

| Case | Entities | Assertions |
|---|---|---|
| A, a turned parent | `R` at `[0, 1.6, 10]`, rotation `[0, 90, 0]`; `cam_r`, its child at `[0, 0, 0]`, rotation `[−10, 0, 0]`; `ahead_r` at `[−3.939231012, 0.905407289, 10]`; `local_r` at `[0, 0.905407289, 6.060768988]` | `centred cam_r ahead_r` (0.001); `out_of_frame cam_r local_r` |
| B, a mirrored parent | `P` at `[0, 1, 0]`, rotation `[0, 30, 0]`, scale `[−1, 1, 1]`; `cam_m`, its child at `[1, 0, 0]`, rotation `[0, 20, 0]`; `ahead_m` at `[−3.930203176, 1, −2.071150439]`; `local_m` at `[−2.234105977, 1, −3.258770483]`; `mirror_m` at `[−1.560618114, 1, −3.439231012]` | `centred cam_m ahead_m` (0.001); `out_of_frame cam_m local_m`; `out_of_frame cam_m mirror_m` |
| C, a stretched parent | `Q` at `[10, 1, 0]`, scale `[2, 1, 1]`; `cam_q`, its child, rotation `[0, 45, 0]`; `ahead_q` at `[7.171572875, 1, −2.828427125]` | `centred cam_q ahead_q` (0.001) |

What each case tells apart (`Ry(ψ)·[0, 0, −1] = [−sin ψ, 0, −cos ψ]`):

- **A.** Proposed forward `Ry(90)·Rx(−10)·[0, 0, −1] = [−0.984807753,
  −0.173648178, 0]`; the local rotation alone gives `[0, −0.173648178,
  −0.984807753]`, a quarter-turn away in yaw, so a local-only view
  frames `local_r` and puts `ahead_r` far off the frame.
- **B.** The origin is `[0, 1, 0] + Ry(30)·[−1, 0, 0] = [−0.866025404,
  1, 0.5]` under every rule. Proposed forward `Ry(30)·Ry(20)·[0, 0, −1]
  = Ry(50)·[0, 0, −1] = [−0.766044443, 0, −0.64278761]`. The local
  rotation alone, `Ry(20)`, is 30° off, where `ahead_m` projects at
  `|x| = tan 30° / tan 19.574° = 1.624`. A view mirrored through the
  scale, `Ry(30)·S·Ry(20)·[0, 0, −1] = Ry(10)·[0, 0, −1]`, is 40° off,
  `|x| = 2.360`. Each wrong rule fails `centred cam_m ahead_m`, and each
  marker the proposed rule must not frame is 30° or 40° off its axis:
  clear of the half-field and of 90°, so no verdict rests on a depth
  near zero.
- **C.** Proposed forward `[−0.707106781, 0, −0.707106781]`; a view
  pushed through the scale, `diag(2, 1, 1)·f` normalized, is
  `[−0.894427191, 0, −0.447213595]`, 18.435° off: `ahead_q` stays in
  frame there, at `|x| = 0.9375`, and `centred` fails it. `Q` has no
  rotation, so the local-only reading passes C; C pins decision 3
  against a binding that composes the scale.

[`conformance/cinematography-parents-tracks.json`](../../conformance/cinematography-parents-tracks.json)
and its outcomes, for Rust alone (the only track evaluator), in the
timed `view` kind of the 0.4 track outcomes, tolerance 1e-6. `rig` at
`[0, 1.6, 4]` keys rotation `[0, 0, 0]` at 0 s and `[0, 90, 0]` at 4 s;
`cam`, its child at `[0, 0, 0]`, rotation `[−10, 0, 0]`. With `ψ =
22.5·t`, forward is `[−sin ψ·cos 10°, −sin 10°, −cos ψ·cos 10°]` and up
`[−sin 10°·sin ψ, cos 10°, −sin 10°·cos ψ]`:

| t | position | forward | up |
|---|---|---|---|
| 0 | `[0, 1.6, 4]` | `[0, −0.173648177667, −0.984807753012]` | `[0, 0.984807753012, −0.173648177667]` |
| 2 | `[0, 1.6, 4]` | `[−0.696364240320, −0.173648177667, −0.696364240320]` | `[−0.122787803969, 0.984807753012, −0.122787803969]` |
| 4 | `[0, 1.6, 4]` | `[−0.984807753012, −0.173648177667, 0]` | `[−0.173648177667, 0.984807753012, 0]` |

Every keyed angle is exact in `f32` (0, 45, 90 and −10), so the
transforms' single precision leaves the 1e-6 tolerance untouched.

**Before and after.** On the code before this change, every reference
fails the static pair, at five of its six assertions, the same five in
each: `cam_r` puts `ahead_r` at `(−91.85, −21.27)` in frame-half units
and frames `local_r` at its centre; `cam_m` puts `ahead_m` at `x =
−1.624` and frames both `local_m` (centre) and `mirror_m` (`x =
0.496`). Rust fails the timed pair at t = 2 and t = 4, its forward
`[0, −0.173648, −0.984808]` at every time. After it, all four pass the
static pair and Rust the timed one.

## The cost

No new field and no new kind, so the minor-schema rule does not apply;
world schema version 3 and package format 2 are unchanged. The meaning
of an unaimed camera's view under a rotated parent changes, which is
why the change is an extension version step (0.4 to 0.5) and not a
clarification of 0.4. A reader at 0.4 keeps every field and draws such
a camera's view as 0.4 says; nothing is dropped or misread as something
else. No world in this repository has a camera under a parent, so no
existing case and no example changes.

The four camera evaluators change in one function each, and the
schema's `aim` description with its four copies. At the version step
the Rust crate, the npm package, the PyPI package and the Swift tag are
released, each a new minor, together with the motion rule's cameras;
Kotlin has no camera evaluator and no published release, so its
schema copy changes in the repository only. Until a viewer takes the
release, it shows a camera on a turned rig looking down its own −Z, as
today.

## Landing condition

Per [CONTRIBUTING](../../CONTRIBUTING.md), two implementers' sign-off,
the same two as [rfcs/motion-behaviors.md](motion-behaviors.md). This
page and its cases merge marked proposed, as the motion behaviors' did;
the version step to 0.5 waits for the two implementers' sign-offs, the
JS reference's and a renderer's:

1. The maintainer decides the open points: done on 2026-12-04, all
   five, the rule and its version and decisions 3, 4 and 5 as written.
2. The JS reference passes the static pair: done, in
   `js/test/cinematography.test.mjs`, which CI runs. The JS
   implementer's sign-off is still to come.
3. A second renderer draws it: the Swift package passes the static
   pair; worldwalk on Apple, which draws shots with it, picks it up in
   its own release, and that renderer's sign-off is still to come.
4. The field description changes and the schema is regenerated, its
   shipped copies refreshed: done. LocalGPT's world-types takes the
   same `aim` doc comment so its schema snapshot stays in step: still to
   do, on the LocalGPT side, once this lands.
5. ext-cinematography takes the version step to 0.5 once, for this rule
   and the motion RFC's together, when both land: the registry's
   version, both RFCs' cases in its conformance list, the schema's top
   description, and the releases. Until then the rule reads "proposed"
   on the 0.4 page.
