//! What is in a world: its entities grouped, each group counted, with the
//! group's own size. A read-only helper for a tool that lists a world's
//! contents.
//!
//! This is a tool convention, not format behaviour: the module reads the
//! document and adds no rule to it.
//!
//! An entity is grouped by the first of these it has:
//!
//! 1. a creation: the one it is an instance of (`instance_of`), else the
//!    one it belongs to (`creation_id`). `instance_of` wins when both are
//!    set and name different creations;
//! 2. a model file (`mesh_asset`), by its path. The `node` it picks is
//!    ignored, so entities drawing different nodes of one file share a
//!    group;
//! 3. a shape, by its kind (`cuboid`, `sphere`, …);
//! 4. what it carries: a light, else a sound (`audio`), else nothing.
//!
//! Names are never read for grouping.
//!
//! **Sizes.** A size is in metres, full extents per axis. It is the
//! object's own, before any transform of its own or of a parent's. A
//! shape's size is the box the format states for the shape, which
//! [`Shape::local_aabb_half`](crate::Shape::local_aabb_half) gives (doubled):
//! conservative where the exact extent is smaller (a tetrahedron, an
//! icosahedron and most prisms). A creation's is its definition's
//! `bbox_half`, doubled. A creation whose `bbox_half` is all
//! zeros, or that has no definition, shows no size. A model file's group
//! has no size, and neither has a light, a sound or nothing. A shape
//! group's size is the smallest and the largest over its members, per
//! axis ([`Size`]).
//!
//! **Input.** The entities are listed as given. Nothing is expanded:
//! before [`expand_instances`](crate::expand_instances) an instance is one
//! member of its creation's group; after it, the expanded parts carry the
//! creation's `creation_id` and join that group too, so the counts include
//! them only when the input has been expanded. A `WorldDoc`
//! (`doc.entities()`, `&doc.creations`) and a `WorldManifest`
//! (`&m.entities`, `&m.creations`) both serve.
//!
//! **Order.** Groups come most members first, then by label, then by key:
//! variant order, then the creation's id, the path or the kind (so two
//! creations with one name come in id order). Members come in id order.
//!
//! ```
//! use openworldformat::contents::{GroupKey, group_entities};
//! use openworldformat::{Shape, WorldEntity};
//!
//! let mut a = WorldEntity::new(1, "crate");
//! a.shape = Some(Shape::Cuboid { x: 1.0, y: 2.0, z: 0.5 });
//! let mut b = WorldEntity::new(2, "big crate");
//! b.shape = Some(Shape::Cuboid { x: 3.0, y: 2.0, z: 0.5 });
//! let marker = WorldEntity::new(3, "marker");
//!
//! let groups = group_entities([&a, &b, &marker], &[]);
//! assert_eq!(groups[0].key, GroupKey::Shape("cuboid"));
//! assert_eq!(groups[0].count(), 2);
//! assert_eq!(groups[0].size.unwrap().to_string(), "1–3 × 2 × 0.5 m");
//! assert_eq!(groups[1].label, "nothing to draw");
//! ```

use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::fmt;

use crate::creation::CreationDef;
use crate::entity::WorldEntity;
use crate::identity::{CreationId, EntityId};

/// What a group is. The variants are in the order an entity is tried
/// against. Keys order by variant, then by the creation's id, the path or
/// the kind; that order breaks ties between groups with the same count and
/// label.
#[non_exhaustive]
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum GroupKey {
    /// Instances of, and parts belonging to, one creation.
    Creation(CreationId),
    /// Entities drawing one model file, by its path in the package.
    Mesh(String),
    /// Entities with a shape of one kind (`cuboid`, `sphere`, …).
    Shape(&'static str),
    /// No creation, model file or shape, but a light.
    Light,
    /// No creation, model file, shape or light, but a sound.
    Audio,
    /// Nothing to draw and nothing carried.
    Nothing,
}

impl GroupKey {
    /// The key's kind as a machine name: `creation`, `mesh`, `shape`,
    /// `light`, `audio` or `nothing`.
    pub fn as_str(&self) -> &'static str {
        match self {
            GroupKey::Creation(_) => "creation",
            GroupKey::Mesh(_) => "mesh",
            GroupKey::Shape(_) => "shape",
            GroupKey::Light => "light",
            GroupKey::Audio => "audio",
            GroupKey::Nothing => "nothing",
        }
    }

    /// Variant first, then what it holds. The ids have no order of their
    /// own, so the order is written out rather than derived.
    fn rank(&self) -> (u8, u64, &str) {
        match self {
            GroupKey::Creation(id) => (0, id.0, ""),
            GroupKey::Mesh(path) => (1, 0, path.as_str()),
            GroupKey::Shape(kind) => (2, 0, *kind),
            GroupKey::Light => (3, 0, ""),
            GroupKey::Audio => (4, 0, ""),
            GroupKey::Nothing => (5, 0, ""),
        }
    }
}

impl Ord for GroupKey {
    fn cmp(&self, other: &Self) -> Ordering {
        self.rank().cmp(&other.rank())
    }
}

impl PartialOrd for GroupKey {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// A size in metres: full extents per axis (x, y, z), the smallest and the
/// largest over a group's members; equal where every member agrees.
///
/// The numbers are exact. Only the text ([`Display`](fmt::Display)) rounds,
/// to the centimetre: `2 × 1 × 0.5 m`, or per axis `1–2 × 1 × 0.5 m` where
/// the two ends print differently. A NaN extent is outside what the format
/// allows; the range drops it where it can (`f32::min`, `f32::max`), and
/// [`is_range`](Size::is_range) is not meaningful for it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Size {
    pub min: [f32; 3],
    pub max: [f32; 3],
}

impl Size {
    /// One object's size.
    pub fn of(full: [f32; 3]) -> Self {
        Self {
            min: full,
            max: full,
        }
    }

    fn widen(&mut self, full: [f32; 3]) {
        for (axis, value) in full.into_iter().enumerate() {
            self.min[axis] = self.min[axis].min(value);
            self.max[axis] = self.max[axis].max(value);
        }
    }

    /// Whether the members differ in size, however little.
    pub fn is_range(&self) -> bool {
        self.min != self.max
    }
}

/// Each axis to the centimetre, without trailing zeros, then ` m`:
///
/// - one value where the two ends print the same, `lo–hi` where they print
///   differently (`1–3 × 2 × 0.5 m`);
/// - a length that is not zero but rounds to 0 prints `<0.01`, or `>-0.01`
///   when negative; an exact zero prints `0`;
/// - a negative length keeps its sign (`-1`): the helper reads a world and
///   does not repair it;
/// - NaN and infinity print as Rust prints them (`NaN`, `inf`, `-inf`).
impl fmt::Display for Size {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for axis in 0..3 {
            if axis > 0 {
                f.write_str(" × ")?;
            }
            f.write_str(&axis_text(self.min[axis], self.max[axis]))?;
        }
        f.write_str(" m")
    }
}

/// One axis: one value where both ends print the same (`1`, not `1–1`).
fn axis_text(lo: f32, hi: f32) -> String {
    let (lo, hi) = (metres(lo), metres(hi));
    if lo == hi { lo } else { format!("{lo}–{hi}") }
}

/// A length to the centimetre, without trailing zeros.
fn metres(value: f32) -> String {
    let text = format!("{value:.2}");
    let text = text.trim_end_matches('0').trim_end_matches('.');
    if text == "0" || text == "-0" {
        under_a_centimetre(value).unwrap_or("0").to_string()
    } else {
        text.to_string()
    }
}

/// What a length that rounds to zero prints: `<0.01` or `>-0.01` when it
/// is not zero, `None` (so `0`) when it is exactly zero, as a plane's
/// height is.
fn under_a_centimetre(value: f32) -> Option<&'static str> {
    if value > 0.0 {
        Some("<0.01")
    } else if value < 0.0 {
        Some(">-0.01")
    } else {
        None
    }
}

/// One entity of a group.
#[non_exhaustive]
#[derive(Debug, Clone, PartialEq)]
pub struct Member {
    pub id: EntityId,
    pub name: String,
    /// It places a copy of the group's creation (`instance_of`), rather
    /// than belonging to it as a part (`creation_id`).
    pub instance: bool,
    /// Its shape's own size, when it has a shape.
    pub size: Option<[f32; 3]>,
}

/// One group of a world's contents.
#[non_exhaustive]
#[derive(Debug, Clone, PartialEq)]
pub struct Group {
    pub key: GroupKey,
    /// The creation's name, the model file's path, the shape kind,
    /// `light`, `audio` or `nothing to draw`. A creation with no definition
    /// is `creation <id> (not declared)`.
    pub label: String,
    /// False only for a creation with no definition among the creations
    /// given.
    pub declared: bool,
    /// The group's own size, `None` where there is none to give.
    pub size: Option<Size>,
    /// In id order.
    pub members: Vec<Member>,
}

impl Group {
    /// How many entities the group holds.
    pub fn count(&self) -> usize {
        self.members.len()
    }

    /// How many members place a copy of the creation (`instance_of`).
    pub fn instances(&self) -> usize {
        self.members.iter().filter(|m| m.instance).count()
    }
}

/// The group an entity falls in: the first step of the rule it meets.
pub fn group_key(entity: &WorldEntity) -> GroupKey {
    if let Some(instance) = &entity.instance_of {
        GroupKey::Creation(instance.creation)
    } else if let Some(creation) = entity.creation_id {
        GroupKey::Creation(creation)
    } else if let Some(mesh) = &entity.mesh_asset {
        GroupKey::Mesh(mesh.path.clone())
    } else if let Some(shape) = &entity.shape {
        GroupKey::Shape(shape.kind())
    } else if entity.light.is_some() {
        GroupKey::Light
    } else if entity.audio.is_some() {
        GroupKey::Audio
    } else {
        GroupKey::Nothing
    }
}

fn full(half: [f32; 3]) -> [f32; 3] {
    half.map(|h| h * 2.0)
}

/// The entities grouped, most members first, then by label, then by key.
/// `creations` names and sizes the creation groups.
pub fn group_entities<'a>(
    entities: impl IntoIterator<Item = &'a WorldEntity>,
    creations: &[CreationDef],
) -> Vec<Group> {
    let mut groups: BTreeMap<GroupKey, Vec<Member>> = BTreeMap::new();
    for entity in entities {
        groups.entry(group_key(entity)).or_default().push(Member {
            id: entity.id,
            name: entity.name.as_str().to_string(),
            instance: entity.instance_of.is_some(),
            size: entity.shape.as_ref().map(|s| full(s.local_aabb_half())),
        });
    }
    let mut rows: Vec<Group> = groups
        .into_iter()
        .map(|(key, mut members)| {
            members.sort_by_key(|m| m.id.0);
            let mut declared = true;
            let (label, size) = match &key {
                GroupKey::Creation(id) => match creations.iter().find(|c| c.id == *id) {
                    // A box of zeros shows no size.
                    Some(c) => (
                        c.name.clone(),
                        (c.bbox_half != [0.0; 3]).then(|| Size::of(full(c.bbox_half))),
                    ),
                    None => {
                        declared = false;
                        (format!("creation {} (not declared)", id.0), None)
                    }
                },
                GroupKey::Mesh(path) => (path.clone(), None),
                GroupKey::Shape(shape) => {
                    let mut sizes = members.iter().filter_map(|m| m.size);
                    let size = sizes.next().map(|first| {
                        let mut size = Size::of(first);
                        sizes.for_each(|s| size.widen(s));
                        size
                    });
                    (shape.to_string(), size)
                }
                GroupKey::Light => ("light".to_string(), None),
                GroupKey::Audio => ("audio".to_string(), None),
                GroupKey::Nothing => ("nothing to draw".to_string(), None),
            };
            Group {
                key,
                label,
                declared,
                size,
                members,
            }
        })
        .collect();
    // Stable, so groups with the same count and label keep the key order
    // the map gave them.
    rows.sort_by(|a, b| {
        b.count()
            .cmp(&a.count())
            .then_with(|| a.label.cmp(&b.label))
    });
    rows
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        AudioDef, AudioKind, AudioSource, EntityName, InstanceOf, LightDef, MeshAssetRef, Rolloff,
        Shape,
    };

    fn shaped(id: u64, name: &str, shape: Shape) -> WorldEntity {
        let mut e = WorldEntity::new(id, name);
        e.shape = Some(shape);
        e
    }

    fn cuboid(x: f32, y: f32, z: f32) -> Shape {
        Shape::Cuboid { x, y, z }
    }

    fn creation(id: u64, name: &str, bbox_half: [f32; 3]) -> CreationDef {
        CreationDef {
            id: CreationId(id),
            name: name.to_string(),
            semantic_category: None,
            bbox_half,
            entities: Vec::new(),
            parts: Vec::new(),
            extra: Default::default(),
        }
    }

    fn wind() -> AudioDef {
        AudioDef {
            kind: AudioKind::Ambient,
            source: AudioSource::Wind {
                speed: 0.5,
                gustiness: 0.5,
            },
            volume: 1.0,
            radius: None,
            rolloff: Rolloff::default(),
        }
    }

    fn instance(id: u64, name: &str, of: u64) -> WorldEntity {
        let mut e = WorldEntity::new(id, name);
        e.instance_of = Some(InstanceOf {
            creation: CreationId(of),
            overrides: Vec::new(),
        });
        e
    }

    fn group<'a>(rows: &'a [Group], label: &str) -> &'a Group {
        rows.iter()
            .find(|g| g.label == label)
            .unwrap_or_else(|| panic!("no group {label}: {rows:#?}"))
    }

    fn ids(group: &Group) -> Vec<u64> {
        group.members.iter().map(|m| m.id.0).collect()
    }

    // ---- The rule ----

    #[test]
    fn instances_and_parts_of_one_creation_count_together() {
        let tree = creation(7, "oak_tree", [1.5, 3.0, 1.5]);
        let mut entities = Vec::new();
        for (id, name) in [(1, "oak"), (2, "elm"), (3, "willow")] {
            entities.push(instance(id, name, 7));
        }
        // A part under the first, belonging to the creation: in the group,
        // not an instance, and its own shape does not make it a cylinder.
        let mut part = shaped(
            4,
            "oak/trunk",
            Shape::Cylinder {
                radius: 0.3,
                height: 4.0,
            },
        );
        part.creation_id = Some(CreationId(7));
        part.parent = Some(EntityId(1));
        entities.push(part);

        let rows = group_entities(&entities, &[tree]);
        assert_eq!(rows.len(), 1);
        let trees = &rows[0];
        assert_eq!(trees.key, GroupKey::Creation(CreationId(7)));
        assert_eq!(trees.label, "oak_tree");
        assert_eq!(trees.count(), 4);
        assert_eq!(trees.instances(), 3);
        // The creation's stated box, not the trunk's.
        assert_eq!(trees.size, Some(Size::of([3.0, 6.0, 3.0])));
        assert_eq!(trees.size.unwrap().to_string(), "3 × 6 × 3 m");
    }

    #[test]
    fn a_creation_without_a_box_or_a_declaration_has_no_size() {
        let mut a = WorldEntity::new(1, "a");
        a.creation_id = Some(CreationId(1));
        let mut b = WorldEntity::new(2, "b");
        b.creation_id = Some(CreationId(2));
        let rows = group_entities([&a, &b], &[creation(1, "house", [0.0; 3])]);
        assert_eq!(group(&rows, "house").size, None);
        assert_eq!(group(&rows, "creation 2 (not declared)").size, None);
    }

    #[test]
    fn a_mesh_asset_groups_by_path_and_has_no_size() {
        let mut statue = WorldEntity::new(1, "statue");
        statue.mesh_asset = Some(MeshAssetRef::new("statue.glb"));
        // A shape beside the mesh does not move it out of the mesh's group.
        statue.shape = Some(cuboid(1.0, 1.0, 1.0));
        let mut copy = statue.clone();
        copy.id = EntityId(2);
        copy.name = EntityName::new("statue-2");
        // Another node of the same file: the node is ignored for grouping.
        copy.mesh_asset.as_mut().unwrap().node = Some("plinth".to_string());
        let mut other = WorldEntity::new(3, "bench");
        other.mesh_asset = Some(MeshAssetRef::new("bench.glb"));
        let rows = group_entities([&statue, &copy, &other], &[]);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].key, GroupKey::Mesh("statue.glb".to_string()));
        assert_eq!(rows[0].count(), 2);
        assert_eq!(rows[0].size, None);
        assert_eq!(rows[1].label, "bench.glb");
    }

    #[test]
    fn two_shape_kinds_are_two_groups() {
        let entities = [
            shaped(1, "a", cuboid(1.0, 1.0, 1.0)),
            shaped(2, "b", Shape::Sphere { radius: 0.5 }),
            shaped(3, "c", cuboid(1.0, 1.0, 1.0)),
        ];
        let rows = group_entities(&entities, &[]);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].label, "cuboid");
        assert_eq!(rows[0].count(), 2);
        assert_eq!(ids(&rows[0]), [1, 3]);
        assert!(!rows[0].size.unwrap().is_range());
        assert_eq!(rows[1].key, GroupKey::Shape("sphere"));
        assert_eq!(rows[1].size.unwrap().to_string(), "1 × 1 × 1 m");
    }

    #[test]
    fn mixed_sizes_in_one_group_show_the_range() {
        let entities = [
            shaped(1, "small", cuboid(1.0, 2.0, 0.5)),
            shaped(2, "large", cuboid(3.0, 2.0, 0.25)),
        ];
        let rows = group_entities(&entities, &[]);
        let size = rows[0].size.unwrap();
        assert!(size.is_range());
        assert_eq!(size.min, [1.0, 2.0, 0.25]);
        assert_eq!(size.max, [3.0, 2.0, 0.5]);
        assert_eq!(size.to_string(), "1–3 × 2 × 0.25–0.5 m");
    }

    #[test]
    fn a_size_is_the_shapes_own_not_its_transforms() {
        let mut big = shaped(1, "big", cuboid(1.0, 1.0, 1.0));
        big.transform.scale = [10.0, 10.0, 10.0];
        let rows = group_entities([&big], &[]);
        assert_eq!(rows[0].size.unwrap().to_string(), "1 × 1 × 1 m");
    }

    #[test]
    fn what_has_nothing_to_draw_groups_by_what_it_carries() {
        let empty = WorldEntity::new(1, "marker");
        let mut lamp = WorldEntity::new(2, "lamp");
        lamp.light = Some(LightDef::default());
        // A light and audio together: the light comes first.
        lamp.audio = Some(wind());
        let mut speaker = WorldEntity::new(3, "speaker");
        speaker.audio = Some(wind());
        let rows = group_entities([&empty, &lamp, &speaker], &[]);
        let nothing = group(&rows, "nothing to draw");
        assert_eq!(nothing.key, GroupKey::Nothing);
        assert_eq!(nothing.count(), 1);
        assert_eq!(nothing.size, None);
        let light = group(&rows, "light");
        assert_eq!(light.key, GroupKey::Light);
        assert_eq!(ids(light), [2]);
        assert_eq!(light.size, None);
        let audio = group(&rows, "audio");
        assert_eq!(audio.key, GroupKey::Audio);
        assert_eq!(ids(audio), [3]);
    }

    #[test]
    fn names_never_group() {
        let entities = [
            shaped(1, "crate", cuboid(1.0, 1.0, 1.0)),
            shaped(2, "crate-2", Shape::Sphere { radius: 1.0 }),
            shaped(
                3,
                "crate_3",
                Shape::Cone {
                    radius: 1.0,
                    height: 1.0,
                },
            ),
        ];
        assert_eq!(group_entities(&entities, &[]).len(), 3);
    }

    #[test]
    fn most_members_first_then_by_label() {
        // Light, audio and nothing at one member each: the keys' own order
        // is light, audio, nothing; by label it is audio, light, nothing.
        let mut lamp = WorldEntity::new(4, "lamp");
        lamp.light = Some(LightDef::default());
        let mut speaker = WorldEntity::new(5, "speaker");
        speaker.audio = Some(wind());
        let entities = [
            shaped(1, "s", Shape::Sphere { radius: 1.0 }),
            shaped(2, "t", Shape::Sphere { radius: 1.0 }),
            lamp,
            speaker,
            WorldEntity::new(6, "empty"),
        ];
        let labels: Vec<String> = group_entities(&entities, &[])
            .into_iter()
            .map(|g| g.label)
            .collect();
        assert_eq!(labels, ["sphere", "audio", "light", "nothing to draw"]);
    }

    #[test]
    fn instance_of_wins_over_a_different_creation_id() {
        let mut copy = instance(1, "copy", 2);
        copy.creation_id = Some(CreationId(3));
        let rows = group_entities([&copy], &[creation(2, "lamp_post", [0.0; 3])]);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].key, GroupKey::Creation(CreationId(2)));
        assert_eq!(rows[0].instances(), 1);
    }

    #[test]
    fn a_creation_wins_over_a_mesh_and_a_shape_over_a_light() {
        let mut part = WorldEntity::new(1, "part");
        part.creation_id = Some(CreationId(4));
        part.mesh_asset = Some(MeshAssetRef::new("statue.glb"));
        let mut lantern = shaped(2, "lantern", cuboid(0.2, 0.3, 0.2));
        lantern.light = Some(LightDef::default());
        let rows = group_entities([&part, &lantern], &[]);
        assert_eq!(rows.len(), 2);
        assert_eq!(group_key(&part), GroupKey::Creation(CreationId(4)));
        assert_eq!(group_key(&lantern), GroupKey::Shape("cuboid"));
        assert!(rows.iter().all(|g| g.key != GroupKey::Light));
        assert!(rows.iter().all(|g| !matches!(g.key, GroupKey::Mesh(_))));
    }

    #[test]
    fn an_empty_world_has_no_groups() {
        assert!(group_entities(std::iter::empty(), &[]).is_empty());
    }

    #[test]
    fn metres_read_plainly() {
        assert_eq!(metres(2.0), "2");
        assert_eq!(metres(0.5), "0.5");
        assert_eq!(metres(1.234), "1.23");
        assert_eq!(metres(0.0), "0");
    }

    #[test]
    fn same_count_and_label_come_in_key_order() {
        // A creation named like a shape kind, a model file named like a
        // carried thing, and two creations with one name: one member each,
        // given in the reverse of the order they come out.
        let mut light = WorldEntity::new(1, "lamp");
        light.light = Some(LightDef::default());
        let mut model = WorldEntity::new(2, "model");
        model.mesh_asset = Some(MeshAssetRef::new("light"));
        let block = shaped(3, "block", cuboid(1.0, 1.0, 1.0));
        let mut post_10 = WorldEntity::new(4, "post-10");
        post_10.creation_id = Some(CreationId(10));
        let mut post_2 = WorldEntity::new(5, "post-2");
        post_2.creation_id = Some(CreationId(2));
        let mut box_part = WorldEntity::new(6, "box");
        box_part.creation_id = Some(CreationId(1));
        let creations = [
            creation(10, "post", [0.0; 3]),
            creation(2, "post", [0.0; 3]),
            creation(1, "cuboid", [0.0; 3]),
        ];
        let rows = group_entities(
            [&post_2, &post_10, &light, &model, &block, &box_part],
            &creations,
        );
        let keys: Vec<GroupKey> = rows.into_iter().map(|g| g.key).collect();
        assert_eq!(
            keys,
            [
                GroupKey::Creation(CreationId(1)),
                GroupKey::Shape("cuboid"),
                GroupKey::Mesh("light".to_string()),
                GroupKey::Light,
                GroupKey::Creation(CreationId(2)),
                GroupKey::Creation(CreationId(10)),
            ]
        );
    }

    #[test]
    fn expanded_parts_join_their_creations_group() {
        let trunk = shaped(
            1,
            "trunk",
            Shape::Cylinder {
                radius: 0.3,
                height: 3.0,
            },
        );
        let mut leaves = shaped(2, "leaves", Shape::Sphere { radius: 1.5 });
        leaves.parent = Some(EntityId(1));
        let mut tree = creation(7, "oak_tree", [1.5, 3.0, 1.5]);
        tree.parts = vec![trunk, leaves];
        let entities = [instance(1, "oak_1", 7), instance(2, "oak_2", 7)];
        let creations = [tree];

        let given = group_entities(&entities, &creations);
        assert_eq!(given.len(), 1);
        assert_eq!(given[0].count(), 2);
        assert_eq!(given[0].instances(), 2);

        let expanded = crate::expand_instances(&entities, &creations, 100);
        let rows = group_entities(&expanded, &creations);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].key, GroupKey::Creation(CreationId(7)));
        assert_eq!(rows[0].count(), 6);
        assert_eq!(rows[0].instances(), 2);
    }

    // ---- The size text, keys and flags ----

    #[test]
    fn ends_that_print_the_same_print_once() {
        assert_eq!(axis_text(1.001, 1.004), "1");
        assert_eq!(axis_text(1.0, 2.0), "1–2");
        let size = Size {
            min: [1.001, 2.0, 0.5],
            max: [1.004, 2.0, 0.5],
        };
        // The numbers stay exact: the members do differ.
        assert!(size.is_range());
        assert_eq!(size.to_string(), "1 × 2 × 0.5 m");
    }

    #[test]
    fn a_length_under_a_centimetre_is_not_zero() {
        assert_eq!(under_a_centimetre(0.001), Some("<0.01"));
        assert_eq!(under_a_centimetre(-0.001), Some(">-0.01"));
        assert_eq!(under_a_centimetre(0.0), None);
        assert_eq!(under_a_centimetre(-0.0), None);
        assert_eq!(metres(0.004), "<0.01");
        assert_eq!(metres(-0.004), ">-0.01");
        // Exactly zero, as a plane's height is, and a negative zero.
        assert_eq!(metres(0.0), "0");
        assert_eq!(metres(-0.0), "0");
        // Large enough to round up to a centimetre: printed as such.
        assert_eq!(metres(0.006), "0.01");
        // A plane is 0 high by definition, and still prints 0.
        let plane = shaped(1, "ground", Shape::Plane { x: 50.0, z: 50.0 });
        let rows = group_entities([&plane], &[]);
        assert_eq!(rows[0].size.unwrap().to_string(), "50 × 0 × 50 m");
        // A range where only one end is tiny.
        assert_eq!(axis_text(0.001, 1.0), "<0.01–1");
        // Both ends tiny but different print as one value.
        assert_eq!(axis_text(0.001, 0.003), "<0.01");
    }

    #[test]
    fn a_negative_size_keeps_its_sign() {
        assert_eq!(metres(-1.0), "-1");
        assert_eq!(axis_text(-1.0, 2.0), "-1–2");
        let size = Size {
            min: [-1.0, -0.5, 1.0],
            max: [2.0, -0.5, 1.0],
        };
        assert_eq!(size.to_string(), "-1–2 × -0.5 × 1 m");
    }

    #[test]
    fn no_size_panics() {
        let odd = [f32::NAN, f32::INFINITY, f32::NEG_INFINITY];
        let mut size = Size::of(odd);
        size.widen([1.0, f32::NAN, 0.0]);
        let _ = size.to_string();
        let _ = size.is_range();
        let entities = [
            shaped(1, "nan", cuboid(f32::NAN, 1.0, 1.0)),
            shaped(2, "inf", cuboid(f32::INFINITY, f32::NEG_INFINITY, 1.0)),
            shaped(3, "plain", cuboid(1.0, 1.0, 1.0)),
        ];
        let mut odd_creation = WorldEntity::new(4, "odd");
        odd_creation.creation_id = Some(CreationId(9));
        let creations = [creation(9, "odd", [f32::NAN, f32::INFINITY, -1.0])];
        for group in group_entities(entities.iter().chain([&odd_creation]), &creations) {
            if let Some(size) = group.size {
                let _ = size.to_string();
            }
        }
    }

    #[test]
    fn every_key_has_a_machine_name() {
        let names: Vec<&str> = [
            GroupKey::Creation(CreationId(1)),
            GroupKey::Mesh("a.glb".to_string()),
            GroupKey::Shape("cuboid"),
            GroupKey::Light,
            GroupKey::Audio,
            GroupKey::Nothing,
        ]
        .iter()
        .map(GroupKey::as_str)
        .collect();
        assert_eq!(
            names,
            ["creation", "mesh", "shape", "light", "audio", "nothing"]
        );
    }

    #[test]
    fn declared_is_false_only_for_a_creation_with_no_definition() {
        let mut house = WorldEntity::new(1, "house");
        house.creation_id = Some(CreationId(1));
        let mut ghost = WorldEntity::new(2, "ghost");
        ghost.creation_id = Some(CreationId(2));
        let rock = shaped(3, "rock", Shape::Sphere { radius: 1.0 });
        let rows = group_entities([&house, &ghost, &rock], &[creation(1, "house", [1.0; 3])]);
        assert!(group(&rows, "house").declared);
        assert!(!group(&rows, "creation 2 (not declared)").declared);
        assert!(group(&rows, "sphere").declared);
    }

    #[test]
    fn keys_order_by_variant_then_by_what_they_hold() {
        let keys = [
            GroupKey::Creation(CreationId(2)),
            GroupKey::Creation(CreationId(10)),
            GroupKey::Mesh("a.glb".to_string()),
            GroupKey::Mesh("b.glb".to_string()),
            GroupKey::Shape("cuboid"),
            GroupKey::Light,
            GroupKey::Audio,
            GroupKey::Nothing,
        ];
        for pair in keys.windows(2) {
            assert!(pair[0] < pair[1], "{:?} < {:?}", pair[0], pair[1]);
        }
    }
    #[test]
    fn a_tiny_end_beside_zero_or_its_negative_prints_both() {
        assert_eq!(axis_text(-0.001, 0.001), ">-0.01–<0.01");
        assert_eq!(axis_text(0.0, 0.001), "0–<0.01");
    }
}
