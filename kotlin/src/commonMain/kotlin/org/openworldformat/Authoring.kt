// Authoring: what an authority does with a batch of ops an author sends
// (spec/session.md "Authoring"). The fold reads committed ops; this is
// the step before — turning what an agent, a script or a person wrote
// into ops worth committing, or refusing them with reasons.
//
// Each op, in order, against a trial document that already holds the
// batch's earlier ops — and each inner op of a `Batch` the same way,
// against a trial that already holds that `Batch`'s earlier inner ops:
//
// 1. Bind — a string where an entity id goes is a name, resolved to the
//    id it names now; a spawn without an `id` gets the next one.
// 2. Merge — the object-valued struct fields of a patch (`ModifyEntity`'s
//    `transform`, `material`, `light`; `SetEnvironment`'s `env`;
//    `ModifyWorld`'s `meta`, `environment`, `camera`, `avatar`,
//    `soundtrack`) merge into the current value as a JSON merge patch
//    (RFC 7396). The committed op carries the merged whole.
// 3. Read strictly — no key the format would drop.
// 4. Apply — to the trial.
//
// Any failure refuses the whole batch, with a reason per failing op.
// Files are the host's: this package does no I/O — the authority that
// calls this writes the entry and the head (in `manifestText`'s
// canonical bytes).

package org.openworldformat

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * [ingest]'s reply: a batch taken whole, or refused whole — one reason
 * per failing op (`op 2: …`), never a partial write.
 */
sealed class IngestResult {
    /** A batch the world can take. */
    data class Ingested(
        /** The ops to commit: names bound to ids, struct patches merged. */
        val ops: List<JsonElement>,
        /** Entities the batch spawns, name → id. */
        val spawned: Map<String, Int>,
        /** The world after the batch. */
        val state: FoldState,
        /**
         * What validation warns about in the new world — a behavior whose
         * target the batch deleted; an `ext-cast` relationship the batch left
         * dangling, an entity it made and deleted again included, or wrote to
         * an entity number that no entity holds — in the words the Rust
         * crate's validation uses. Warnings never refuse (spec/session.md
         * "Authoring"); an authority puts them on the receipt.
         */
        val warnings: List<String> = emptyList(),
    ) : IngestResult()

    /** Nothing was written: one reason per failing op, `op N: <reason>`. */
    data class Refused(val errors: List<String>) : IngestResult()
}

/**
 * Ingest a batch — `[op, …]` or `{"ops": [op, …], …}` (an envelope's
 * other keys — `author`, `message`, `expected_revision` — are the
 * authority's to read, not this step's) — against a fold state. The
 * state passed in is untouched: a refusal changes nothing, and a
 * success hands the new world back in [IngestResult.Ingested].
 */
fun ingest(state: FoldState, batch: JsonElement): IngestResult {
    val notABatch = "a batch is [op, …] or {\"ops\": [op, …]}"
    val ops: List<JsonElement> = when (batch) {
        is JsonArray -> batch
        is JsonObject -> batch["ops"]?.arr ?: return IngestResult.Refused(listOf(notABatch))
        else -> return IngestResult.Refused(listOf(notABatch))
    }
    if (ops.isEmpty()) return IngestResult.Refused(listOf("the batch holds no ops"))
    var trial = state
    val spawned = LinkedHashMap<String, Int>()
    // What each edit wrote into an ext-cast block, for the warnings.
    val castWritten = HashMap<Int, MutableMap<Int, Pair<Int, Boolean>>>()
    val committed = mutableListOf<JsonElement>()
    val errors = mutableListOf<String>()
    for ((i, raw) in ops.withIndex()) {
        try {
            val (op, step) = takeOp(trial, raw, spawned, castWritten)
            committed.add(op)
            trial = step
        } catch (e: WorldFormatException) {
            errors.add("op $i: ${reasonOf(e)}")
        }
    }
    if (errors.isNotEmpty()) return IngestResult.Refused(errors)
    return IngestResult.Ingested(
        ops = committed,
        spawned = spawned,
        state = trial.copy(appliedEdits = state.appliedEdits + committed.size),
        warnings = receiptWarnings(trial) + castWarnings(state, trial, castWritten),
    )
}

/**
 * Take one op: bind and merge, read strictly, apply, then bind the names
 * it wrote — an op is an entry of one. A `Batch` is taken the same way
 * inner op by inner op, each against a trial that already holds the
 * `Batch`'s earlier ops, at every depth; it reaches the trial whole or
 * not at all. Each edit notes what it wrote into an `ext-cast` block in
 * [castWritten], so an edit inside a `Batch` is seen as one sent alone
 * is. Returns the op as committed and the trial after it.
 *
 * @throws [WorldFormatException] at the first step that fails.
 */
internal fun takeOp(
    trial: FoldState,
    raw: JsonElement,
    spawned: MutableMap<String, Int>,
    castWritten: MutableMap<Int, MutableMap<Int, Pair<Int, Boolean>>>,
): Pair<JsonElement, FoldState> {
    val o = raw.obj
    if (o != null && o.size == 1 && "Batch" in o) {
        val needsOps = "Batch needs an \"ops\" array"
        val body = o.getValue("Batch").obj ?: throw WorldFormatException.invalid(needsOps)
        val inner = body["ops"]?.arr ?: throw WorldFormatException.invalid(needsOps)
        var step = trial
        val taken = inner.map { each ->
            val (op, next) = takeOp(step, each, spawned, castWritten)
            step = next
            op
        }
        return JsonObject(mapOf("Batch" to JsonObject(body + ("ops" to JsonArray(taken))))) to step
    }
    val op = bindOp(trial, raw, spawned)
    strictOp(op)
    val edit = classifyOp(op) as? ClassifiedOp.Edit
        ?: throw WorldFormatException.invalid("only edit ops can be sent")
    var step = applyEdit(trial, edit.name, edit.value)
    for (id in touchedEntityIds(listOf(edit))) {
        val index = step.entities.indexOfFirst { it.id == id }
        if (index >= 0) step = resolveNames(step, index)
    }
    // The committed op carries ids in every marked field, like the
    // document it just changed.
    val committed = bindCommittedRefs(op, step)
    validateCastSelf(committed)
    noteCastEdit(committed, step, castWritten)
    return committed to step
}

/**
 * What the batch left that validation warns about and never refuses
 * (spec/session.md "Authoring": warnings come back on the receipt): a
 * behavior whose target the world no longer holds — a `LookAt` target or
 * an `Orbit` center whose entity a delete took — in the words the Rust
 * crate's validation uses, so a receipt reads the same from every
 * reference.
 */
internal fun receiptWarnings(state: FoldState): List<String> {
    val ids = state.entities.mapTo(HashSet()) { it.id }
    val names = state.entities.mapTo(HashSet()) { it.name }
    val warnings = mutableListOf<String>()
    for (entity in state.entities) {
        val behaviors = entity.fields["behaviors"]?.arr ?: continue
        for (behavior in behaviors) {
            val look = behavior.obj["LookAt"]?.obj
            val orbit = behavior.obj["Orbit"]?.obj
            val (kind, target) = when {
                look != null -> "look_at" to look["target"]
                orbit != null -> "orbit" to orbit["center"]
                else -> continue
            }
            val id = target?.int
            val name = target?.str
            val gone = when {
                id != null -> if (id in ids) continue else "entity $id"
                name != null -> if (name in names) continue else "'$name'"
                else -> continue
            }
            warnings += "Entity '${entity.name}' has a $kind behavior targeting $gone, " +
                "which is not in the world (it looks at nothing until retargeted or dropped)"
        }
    }
    return warnings
}

/** The raw reason, without the `invalid: ` prefix the fold's thrown
 *  form carries — the per-op reasons read as the Swift reference's do. */
private fun reasonOf(e: WorldFormatException): String =
    (e.message ?: "refused").removePrefix("invalid: ")

/** The edit kinds as the refusal messages quote them — [EDIT_KEYS] in
 *  its declared order, which `setOf` keeps. */
private val OP_KIND_LIST: String = EDIT_KEYS.joinToString(", ")

// ---------------------------------------------------------------------------
// Bind
// ---------------------------------------------------------------------------

/**
 * Names to ids, ids for spawns that left theirs out, merged struct
 * patches — on the raw JSON, before it is read. A name binds to the
 * entity [trial] gives it now. [spawned] gains every named spawn as it
 * binds: it is the receipt's list of spawned names, and the next free id
 * is past every id in it; it binds no name.
 *
 * @throws [WorldFormatException] for an op of no shape, no kind or an
 *   unknown one, a name nothing answers to, or a spawn whose id isn't
 *   a number.
 */
internal fun bindOp(trial: FoldState, op: JsonElement, spawned: MutableMap<String, Int>): JsonElement {
    val o = op.obj
        ?: throw WorldFormatException.invalid("an op is an object like {\"SpawnEntity\": {…}}")
    if (o.size != 1) {
        throw WorldFormatException.invalid("an op holds exactly one kind, one of: $OP_KIND_LIST")
    }
    val (kind, body) = o.entries.first()
    val fields: MutableMap<String, JsonElement> = (body.obj ?: JsonObject(emptyMap())).toMutableMap()

    /** A name becomes the id it names now; ids pass through. */
    fun resolve(reference: JsonElement): JsonElement {
        val name = reference.str ?: return reference
        // The name it names now: the trial already holds the batch's
        // earlier ops, its spawns, renames and deletes too.
        val id = trial.entities.firstOrNull { it.name == name }?.id
            ?: throw WorldFormatException.invalid("no entity is named \"$name\"")
        return JsonPrimitive(id)
    }

    /** The top-level bindable entity refs (today: `parent`) bind at op
     *  intake, before the op applies; the deeper ones bind after,
     *  against the world the op made ([bindCommittedRefs],
     *  [resolveNames]) — the same list, walked per pass. */
    fun bindTopLevelRefs(value: JsonObject): JsonObject {
        var out: JsonElement = value
        for (ref in refsOf("entity", EntityRefKind.BINDABLE)) {
            if (ref.path.size == 1) out = walkRefPath(out, ref.path, 0, ::resolve)
        }
        return out as JsonObject
    }

    when (kind) {
        "SpawnEntity" -> {
            val entity = fields["entity"]?.obj?.toMutableMap()
                ?: throw WorldFormatException.invalid("SpawnEntity needs an \"entity\" object")
            val given = entity["id"]
            val id = if (given == null || given.isNull) {
                // The next id: past every id the trial holds, and every id
                // this batch already handed out.
                val declared = trial.scene["next_entity_id"]?.int ?: 1
                val handedOut = spawned.values.maxOfOrNull { it + 1 } ?: 0
                maxOf(declared, handedOut)
            } else {
                plainInt(given)
                    ?: throw WorldFormatException.invalid("a new entity's id is a number, or left out to get one")
            }
            entity["id"] = JsonPrimitive(id)
            val bound = bindTopLevelRefs(JsonObject(entity))
            bound["name"]?.str?.let { name -> spawned[name] = id }
            fields["entity"] = bound
        }

        "ModifyEntity" -> {
            val reference = fields["id"]
                ?: throw WorldFormatException.invalid("ModifyEntity needs an \"id\" (or a name)")
            val id = resolve(reference)
            fields["id"] = id
            val current = trial.entities.firstOrNull { it.id == plainInt(id) }?.fields
            fields["patch"]?.obj?.let { raw ->
                val patch = bindTopLevelRefs(raw).toMutableMap()
                // Merged even where the entity holds no such field: a patch
                // merged into nothing loses its nulls at every depth (RFC 7396).
                for (field in listOf("transform", "material", "light")) {
                    val change = patch[field]?.obj ?: continue
                    patch[field] = mergePatch(current?.get(field) ?: JsonNull, change)
                }
                fields["patch"] = JsonObject(patch)
            }
        }

        "DeleteEntity" -> {
            val reference = fields["id"]
                ?: throw WorldFormatException.invalid("DeleteEntity needs an \"id\" (or a name)")
            fields["id"] = resolve(reference)
        }

        "SetEnvironment" -> {
            val change = fields["env"]?.obj
            if (change != null) fields["env"] = mergePatch(trial.environment?.toJson() ?: JsonNull, change)
        }

        "ModifyWorld" -> {
            fields["patch"]?.obj?.let { raw ->
                val patch = raw.toMutableMap()
                // The avatar's marked refs (today: `model_entity`) bind
                // like any other — a name where an entity id goes resolves
                // at intake (spec/world.md: refs MUST resolve at ingestion).
                raw["avatar"]?.obj?.let { avatar -> patch["avatar"] = eachRef("avatar", avatar, ::resolve) }
                val now = try {
                    toManifest(trial).toJson()
                } catch (e: WorldFormatException) {
                    JsonObject(emptyMap())
                }
                for (field in listOf("meta", "environment", "camera", "avatar", "soundtrack")) {
                    val change = patch[field]?.obj ?: continue
                    patch[field] = mergePatch(now[field] ?: JsonNull, change)
                }
                fields["patch"] = JsonObject(patch)
            }
        }

        "Batch" -> {}  // taken inner op by inner op ([takeOp]), never bound whole

        else -> if (kind !in EDIT_KEYS) {
            throw WorldFormatException.invalid(
                "\"$kind\" isn't an op kind; the format has: $OP_KIND_LIST")
        }
    }
    // A body that wasn't an object passes through untouched — no case
    // could have bound anything into it, and inventing an empty one
    // would paper over the malformed op.
    if (body.obj == null) return op
    return JsonObject(mapOf(kind to JsonObject(fields)))
}

/**
 * Bind the deeper marked refs in a committed op's own JSON — the
 * spawn's entity, the patch — against the state the op just applied
 * to, so the log carries ids in every marked field
 * (spec/session.md: committed ops always carry ids), not only the
 * document. The top-level ones bound at intake.
 *
 * @throws [WorldFormatException] when a ref names no entity.
 */
internal fun bindCommittedRefs(op: JsonElement, state: FoldState): JsonElement {
    val edit = classifyOp(op) as? ClassifiedOp.Edit ?: return op
    val body = edit.value.obj ?: return op
    val field = when (edit.name) {
        "SpawnEntity" -> "entity"
        "ModifyEntity" -> "patch"
        else -> return op
    }
    val target = body[field] ?: return op
    var bound = target
    for (ref in refsOf("entity", EntityRefKind.BINDABLE)) {
        if (ref.path.size == 1) continue  // bound at intake
        bound = walkRefPath(bound, ref.path, 0) { leaf ->
            val name = leaf.str ?: return@walkRefPath leaf
            val id = state.entities.firstOrNull { it.name == name }?.id
                ?: throw WorldFormatException.invalid("no entity named '$name'")
            JsonPrimitive(id)
        }
    }
    if (bound === target) return op
    return JsonObject(mapOf(edit.name to JsonObject(body + (field to bound))))
}

// ---------------------------------------------------------------------------
// Strict reading
// ---------------------------------------------------------------------------

// The keys a patch's struct fields may carry, from the schema's $defs —
// strict ingestion refuses anything else, with a JSON pointer to it
// (spec/profiles.md "Strict Mode"). Registered `ext-*` keys pass, as
// everywhere.
private val TRANSFORM_KEYS: Set<String> = setOf("position", "rotation_degrees", "scale", "visible")
private val MATERIAL_KEYS: Set<String> = setOf(
    "alpha_mode", "base_color_texture", "color", "double_sided", "emissive",
    "emissive_texture", "metallic", "metallic_roughness_texture",
    "normal_map_texture", "reflectance", "roughness", "unlit",
)
private val LIGHT_KEYS: Set<String> = setOf(
    "color", "direction", "inner_angle", "intensity", "light_type",
    "outer_angle", "range", "shadows",
)
private val ENVIRONMENT_KEYS: Set<String> = setOf(
    "ambient_color", "ambient_intensity", "background_color", "fog_color", "fog_density",
)
private val CAMERA_KEYS: Set<String> = setOf("fov_degrees", "look_at", "position")

/** The fields an `ext-about` block holds on an entity and on a creation
 * definition (spec/extensions/about.md). */
private val EXT_ABOUT_DESCRIPTION_FIELDS: Set<String> = setOf("description")
/** The fields it holds on `meta`: the world's setting. */
private val EXT_ABOUT_SETTING_FIELDS: Set<String> = setOf("era", "region", "genre", "tone", "naming", "notes")

/** Strict authoring for an `ext-about` block: a key the page does not
 * name for where the block sits is refused at its pointer, relative to
 * the entity or patch the op carries; values are carried unchecked, and
 * a block that is not an object holds no key. */
private fun validateAbout(host: JsonElement?, allowed: Set<String>, at: String) {
    val block = host?.obj["ext-about"]?.obj ?: return
    for (key in block.keys) {
        if (key !in allowed) throw WorldFormatException.invalid("$at/ext-about/$key: unknown ext-about field")
    }
}

/** The `ext-about` check on an entity or entity patch at [at], and on each
 * override patch its `instance_of` carries, which takes the entity's rule. */
private fun validateAboutEntity(entity: JsonElement?, at: String) {
    validateAbout(entity, EXT_ABOUT_DESCRIPTION_FIELDS, at)
    entity?.obj["instance_of"]?.obj["overrides"]?.arr?.forEachIndexed { k, partOverride ->
        validateAboutEntity(partOverride.obj["patch"], "$at/instance_of/overrides/$k/patch")
    }
}

// ---------------------------------------------------------------------------
// ext-cast: the implementing authority (spec/extensions/cast.md, "Intake").
// The block an op carries is read strictly, as the schema pins it; a
// relationship to the entity itself is refused once its `to` has bound; a
// `to` left dangling is warned of once on that batch's receipt: one the
// batch's delete left (an entity the batch made and deleted again
// included), or one an edit wrote to an entity number that no entity
// holds, as a `look_at` target written that way is. No length limit is
// set: long text is an authority's policy.
// ---------------------------------------------------------------------------

/** The fields of an `ext-cast` block, and of one of its relationships. */
private val EXT_CAST_FIELDS: Set<String> = setOf("role", "prominence", "traits", "relationships")
private val EXT_CAST_RELATIONSHIP_FIELDS: Set<String> = setOf("to", "kind", "note")
private val EXT_CAST_PROMINENCES: Set<String> = setOf("lead", "supporting", "background")

/** The number a JSON number primitive holds (not a string, a bool or null). */
private val JsonElement.castNumber: Double?
    get() = (this as? JsonPrimitive)?.takeIf { it !is JsonNull && !it.isString }?.dbl

/** An entity id as the schema has it: an integer of 0 or more (a JSON
 * number with no fraction, `2.0` included). */
private fun isCastId(value: JsonElement?): Boolean {
    val n = value?.castNumber ?: return false
    return n.isFinite() && n == kotlin.math.floor(n) && n >= 0
}

/** The id a `to` names, when it is an id an entity could hold. */
private fun castIdOf(value: JsonElement?): Int? {
    if (!isCastId(value)) return null
    val n = value!!.castNumber!!
    return if (n <= Int.MAX_VALUE) n.toInt() else null
}

/** Strict authoring for the `ext-cast` block on an entity, an entity
 * patch or a creation's part at [at] (the frame of the entity or patch the
 * op carries), and on each override patch its `instance_of` carries.
 * Absent or `null` (a clear), there is no block to check. Inside a part or
 * an override patch ([local]) any `to` is refused (decision 18): ids there
 * are local to the creation. */
private fun validateCastEntity(entity: JsonElement?, at: String, local: Boolean) {
    entity?.obj["ext-cast"]?.let { validateCastBlock(it, "$at/ext-cast", local) }
    entity?.obj["instance_of"]?.obj["overrides"]?.arr?.forEachIndexed { k, partOverride ->
        validateCastEntity(partOverride.obj["patch"], "$at/instance_of/overrides/$k/patch", true)
    }
}

/** Strings in code-point order, as the other four references sort them.
 * `sorted()` compares UTF-16 units, which puts a character above U+FFFF
 * (a surrogate pair) before one from U+E000 to U+FFFF; lifting the
 * surrogates above that range gives code-point order. */
private val CODE_POINT_ORDER = Comparator<String> { a, b ->
    fun rank(c: Char): Int = c.code + when {
        c.code >= 0xE000 -> -0x800
        c.code >= 0xD800 -> 0x2000
        else -> 0
    }
    for (i in 0 until minOf(a.length, b.length)) {
        if (a[i] != b[i]) return@Comparator rank(a[i]) - rank(b[i])
    }
    a.length - b.length
}

/** One `ext-cast` block at [root], read in a fixed order: the block's
 * keys, `role`, `prominence`, `traits`, then each relationship's keys,
 * `to`, `kind` and `note`. The first fault refuses, at its pointer. */
private fun validateCastBlock(block: JsonElement, root: String, local: Boolean) {
    fun fail(path: String, message: String): Nothing =
        throw WorldFormatException.invalid("$path: $message")
    if (block is JsonNull) return
    val o = block.obj ?: fail(root, "expected an object")
    o.keys.sortedWith(CODE_POINT_ORDER).firstOrNull { it !in EXT_CAST_FIELDS }
        ?.let { fail("$root/$it", "unknown ext-cast field") }
    if ("role" in o && o["role"]?.str == null) fail("$root/role", "expected a string")
    if ("prominence" in o && o["prominence"]?.str !in EXT_CAST_PROMINENCES) {
        fail("$root/prominence", "expected lead, supporting or background")
    }
    if ("traits" in o) {
        val traits = o["traits"]?.arr ?: fail("$root/traits", "expected a list of strings")
        traits.forEachIndexed { n, trait -> if (trait.str == null) fail("$root/traits/$n", "expected a string") }
    }
    if ("relationships" !in o) return
    val relationships = o["relationships"]?.arr ?: fail("$root/relationships", "expected a list of relationships")
    relationships.forEachIndexed { n, value ->
        val path = "$root/relationships/$n"
        val r = value.obj ?: fail(path, "expected an object")
        r.keys.sortedWith(CODE_POINT_ORDER).firstOrNull { it !in EXT_CAST_RELATIONSHIP_FIELDS }
            ?.let { fail("$path/$it", "unknown ext-cast field") }
        val to = r["to"]?.takeIf { it !is JsonNull } ?: fail("$path/to", "to is required")
        if (local) fail("$path/to", "no to inside a creation's part or an override patch")
        if (!isCastId(to) && to.str.isNullOrEmpty()) {
            fail("$path/to", "expected an entity id (an integer of 0 or more) or a name")
        }
        val kind = r["kind"]?.takeIf { it !is JsonNull } ?: fail("$path/kind", "kind is required")
        if (kind.str == null) fail("$path/kind", "expected a string")
        if ("note" in r && r["note"]?.str == null) fail("$path/note", "expected a string")
    }
}

/** A relationship to the entity itself, refused once the op's names have
 * bound: the `to` of the spawn's entity or of the patch against the id it
 * spawns or modifies — by id, by the spawn's own name, by a name an
 * earlier op of the batch gave it, by the name the same patch gives it. */
private fun validateCastSelf(op: JsonElement) {
    val o = op.obj ?: return
    val (host, id) = when {
        "SpawnEntity" in o -> o["SpawnEntity"]?.obj["entity"].let { it to it?.obj["id"]?.castNumber }
        "ModifyEntity" in o -> o["ModifyEntity"]?.obj.let { it["patch"] to it["id"]?.castNumber }
        else -> return
    }
    if (id == null) return
    host?.obj["ext-cast"]?.obj["relationships"]?.arr?.forEachIndexed { n, r ->
        if (isCastId(r.obj["to"]) && r.obj["to"]?.castNumber == id) {
            throw WorldFormatException.invalid("/ext-cast/relationships/$n/to: a relationship to the entity itself")
        }
    }
}

/** What an edit wrote into a block's relationships, read once the edit's
 * names have bound and it has applied: a `SpawnEntity`'s entity, and a
 * `ModifyEntity`'s patch when it carries the key (`null` clears the block,
 * an object replaces it whole) — each relationship's `to` and whether the
 * world the edit made holds an entity of that id. What stood for the
 * holder is replaced; an edit that leaves the block alone leaves an
 * earlier edit's record standing. A `Batch` is reached through its inner
 * ops. Read for the warnings alone: nothing here refuses. */
private fun noteCastEdit(
    op: JsonElement,
    world: FoldState,
    written: MutableMap<Int, MutableMap<Int, Pair<Int, Boolean>>>,
) {
    val o = op.obj ?: return
    val host: JsonObject?
    val id: Int?
    when {
        "SpawnEntity" in o -> {
            host = o["SpawnEntity"]?.obj["entity"]?.obj
            id = castIdOf(host?.get("id"))
        }
        "ModifyEntity" in o -> {
            val body = o["ModifyEntity"]?.obj
            host = body["patch"]?.obj
            // A patch that leaves the key out leaves the block as it stands.
            if (host == null || "ext-cast" !in host) return
            id = castIdOf(body["id"])
        }
        else -> return
    }
    if (id == null) return
    val held = world.entities.mapTo(HashSet()) { it.id }
    val record = HashMap<Int, Pair<Int, Boolean>>()
    host["ext-cast"]?.obj["relationships"]?.arr?.forEachIndexed { n, r ->
        val to = castIdOf(r.obj["to"]) ?: return@forEachIndexed
        record[n] = to to (to in held)
    }
    written[id] = record
}

/** What a batch left dangling (spec/extensions/cast.md, "Intake": warned
 * of on that batch): a relationship, on an entity the world [after] still
 * holds, whose `to` names an entity [after] does not hold, which the
 * batch wrote ([written], from [noteCastEdit]) or which named an entity
 * the world [before] the batch held. One the batch wrote while an entity
 * held the id, and one that stood before the batch, say the batch deleted
 * it — an entity the batch made and deleted again is one it deleted; one
 * the batch wrote to an id no entity held says the id is not in the
 * world, as a `look_at` target written that way says. A relationship the
 * batch neither wrote nor left dangling is an earlier batch's to warn of,
 * so a later batch does not repeat it, and a relationship whose holder
 * went too warns of nothing. Each warns once, whatever else the batch did
 * to what it names. Warnings never refuse. */
internal fun castWarnings(
    before: FoldState,
    after: FoldState,
    written: Map<Int, Map<Int, Pair<Int, Boolean>>>,
): List<String> {
    val held = before.entities.mapTo(HashSet()) { it.id }
    val holds = after.entities.mapTo(HashSet()) { it.id }
    val out = mutableListOf<String>()
    for (entity in after.entities) {
        val record = written[entity.id]
        entity.fields["ext-cast"]?.obj["relationships"]?.arr?.forEachIndexed { n, r ->
            val to = castIdOf(r.obj["to"]) ?: return@forEachIndexed
            // A relationship to an entity the batch leaves warns of nothing.
            if (to in holds) return@forEachIndexed
            fun warn(deleted: Boolean) =
                "Entity '${entity.name}' has an ext-cast relationship to entity $to, " +
                    (if (deleted) "which this batch deleted" else "which is not in the world") +
                    " (it names nothing until repointed or dropped)"
            val wrote = record?.get(n)
            when {
                wrote != null && wrote.first == to -> out += warn(wrote.second)
                to in held -> out += warn(true)
            }
        }
    }
    return out
}

/** Strict authoring for a known 0.4 track, not a track evaluator. */
private fun validateCinematographyTrack(block: JsonElement?) {
    val blockObject = block?.obj ?: return
    val trackValue = blockObject["track"] ?: return
    val root = "/ext-cinematography/track"
    fun fail(path: String, message: String): Nothing =
        throw WorldFormatException.invalid("$path: $message")
    fun obj(value: JsonElement?, path: String): JsonObject = value?.obj ?: fail(path, "expected an object")
    fun known(value: JsonObject, allowed: Set<String>, path: String) {
        for (key in value.keys) if (key !in allowed) fail("$path/$key", "unknown track field")
    }
    fun number(value: JsonObject, field: String, path: String): Double {
        val pointer = "$path/$field"
        val element = value[field] ?: fail(pointer, "$field is required")
        val number = element.dbl.takeIf { (element as? JsonPrimitive)?.isString == false }
        if (number == null || !number.isFinite()) fail(pointer, "expected a finite number")
        return number
    }
    fun enumValue(value: JsonObject, field: String, path: String, allowed: Set<String>, fallback: String): String {
        val element = value[field] ?: return fallback
        val pointer = "$path/$field"
        val string = element.str ?: fail(pointer, "expected a string enum")
        if (string !in allowed) fail(pointer, "expected ${allowed.sorted().joinToString(", ")}")
        return string
    }

    val track = obj(trackValue, root)
    known(track, setOf("clip", "pre", "post", "channels"), root)
    var start: Double? = null
    var end: Double? = null
    val explicitClip = track["clip"] != null
    track["clip"]?.let { clipValue ->
        val path = "$root/clip"
        val clip = obj(clipValue, path)
        known(clip, setOf("start_s", "end_s"), path)
        val clipStart = number(clip, "start_s", path)
        val clipEnd = number(clip, "end_s", path)
        if (clipStart > clipEnd) fail("$path/end_s", "clip end_s must not precede start_s")
        start = clipStart
        end = clipEnd
    }
    val pre = enumValue(track, "pre", root, setOf("hold", "base", "loop"), "hold")
    val post = enumValue(track, "post", root, setOf("hold", "base", "loop"), "hold")
    val channelsPath = "$root/channels"
    val channelsValue = track["channels"] ?: fail(channelsPath, "channels is required")
    val channels = obj(channelsValue, channelsPath)
    known(channels, setOf("translation", "rotation", "scale"), channelsPath)
    if (channels.isEmpty()) fail(channelsPath, "at least one channel is required")
    for (name in listOf("translation", "rotation", "scale")) {
        val keysValue = channels[name] ?: continue
        val channelPath = "$channelsPath/$name"
        val keys = keysValue.arr ?: fail(channelPath, "a channel must be an array of keys")
        if (keys.isEmpty()) fail(channelPath, "a channel must contain at least one key")
        var previous: Double? = null
        for ((index, keyValue) in keys.withIndex()) {
            val keyPath = "$channelPath/$index"
            val key = obj(keyValue, keyPath)
            known(key, setOf("time_s", "value", "interpolation", "easing"), keyPath)
            val time = number(key, "time_s", keyPath)
            if (!explicitClip) {
                start = start?.let { minOf(it, time) } ?: time
                end = end?.let { maxOf(it, time) } ?: time
            }
            if (previous != null && time <= previous) fail("$keyPath/time_s", "key times must be strictly increasing")
            previous = time
            val valuePath = "$keyPath/value"
            val vectorValue = key["value"] ?: fail(valuePath, "value is required")
            val vector = vectorValue.arr ?: fail(valuePath, "value must be an array of three numbers")
            if (vector.size != 3) fail(valuePath, "value must contain exactly three numbers")
            for ((axis, component) in vector.withIndex()) {
                val number = component.dbl.takeIf { (component as? JsonPrimitive)?.isString == false }
                if (number == null || !number.isFinite()) {
                    fail("$valuePath/$axis", "value components must be finite numbers")
                }
            }
            enumValue(key, "interpolation", keyPath, setOf("linear", "step"), "linear")
            enumValue(key, "easing", keyPath,
                setOf("linear", "ease_in", "ease_out", "ease_in_out"), "linear")
        }
    }
    if (start != null && start == end) {
        if (pre == "loop") fail("$root/pre", "loop requires a nonzero clip duration")
        if (post == "loop") fail("$root/post", "loop requires a nonzero clip duration")
    }
}

/**
 * Refuse keys the format would drop, with a path to each. Explicit
 * nulls are fine (they clear). Takes one op that is not a `Batch`:
 * [takeOp] reads a `Batch`'s inner ops one by one.
 *
 * @throws [WorldFormatException] naming every unknown key, `; `-joined.
 */
internal fun strictOp(op: JsonElement) {
    val unknown = mutableListOf<String>()

    fun check(element: JsonElement?, allowed: Set<String>, path: String) {
        val o = element?.obj ?: return
        for (key in o.keys) {
            if (key in allowed) continue
            if (key.startsWith("ext-") && key in REGISTERED_EXTENSIONS) continue
            unknown.add("$path/$key")
        }
    }
    fun checkEntity(entity: JsonElement?, path: String, isPatch: Boolean) {
        check(entity, if (isPatch) STRICT_ENTITY_KEYS - "id" else STRICT_ENTITY_KEYS, path)
        val o = entity?.obj
        check(o["transform"], TRANSFORM_KEYS, "$path/transform")
        check(o["material"], MATERIAL_KEYS, "$path/material")
        check(o["light"], LIGHT_KEYS, "$path/light")
    }

    val o = op.obj ?: return
    if (o.size != 1) return
    val (kind, body) = o.entries.first()
    val b = body.obj
    when (kind) {
        "SpawnEntity" -> {
            check(body, setOf("entity"), "/$kind")
            checkEntity(b["entity"], "/$kind/entity", isPatch = false)
            validateCinematographyTrack(b["entity"]?.obj["ext-cinematography"])
            validateAboutEntity(b["entity"], "")
            validateCastEntity(b["entity"], "", false)
        }
        "ModifyEntity" -> {
            check(body, setOf("id", "patch"), "/$kind")
            checkEntity(b["patch"], "/$kind/patch", isPatch = true)
            validateCinematographyTrack(b["patch"]?.obj["ext-cinematography"])
            validateAboutEntity(b["patch"], "")
            validateCastEntity(b["patch"], "", false)
        }
        "DeleteEntity" -> check(body, setOf("id"), "/$kind")
        "SetEnvironment" -> check(b["env"], ENVIRONMENT_KEYS, "/$kind/env")
        "SetCamera" -> check(b["camera"], CAMERA_KEYS, "/$kind/camera")
        "ModifyWorld" -> {
            val patch = b["patch"]
            check(patch, WORLD_PATCH_KEYS.toSet(), "/$kind/patch")
            val p = patch?.obj
            check(p["meta"], STRICT_META_KEYS, "/$kind/patch/meta")
            check(p["environment"], ENVIRONMENT_KEYS, "/$kind/patch/environment")
            check(p["camera"], CAMERA_KEYS, "/$kind/patch/camera")
            validateAbout(p["meta"], EXT_ABOUT_SETTING_FIELDS, "/meta")
            p["creations"]?.arr?.forEachIndexed { i, creation ->
                validateAbout(creation, EXT_ABOUT_DESCRIPTION_FIELDS, "/creations/$i")
                creation.obj["parts"]?.arr?.forEachIndexed { j, part ->
                    validateAboutEntity(part, "/creations/$i/parts/$j")
                    validateCastEntity(part, "/creations/$i/parts/$j", true)
                }
            }
        }
    }
    if (unknown.isNotEmpty()) {
        throw WorldFormatException.invalid(
            unknown.joinToString("; ") { "$it is not a field of the format" })
    }
}

// ---------------------------------------------------------------------------
// JSON merge patch
// ---------------------------------------------------------------------------

/**
 * JSON merge patch (RFC 7396): objects merge key by key, `null`
 * removes, anything else replaces — the rule ingestion merges a patch's
 * struct fields by. An object merged into a value that is not one
 * (`null`, a number, an array) merges into an empty object, so a `null`
 * is stripped at every depth, also where the current value has no such
 * member; arrays are replaced whole.
 */
fun mergePatch(current: JsonElement, change: JsonElement): JsonElement {
    val delta = change.obj ?: return change
    val out = current.obj?.toMutableMap() ?: mutableMapOf()
    for ((key, value) in delta) {
        if (value is JsonNull) {
            out.remove(key)
        } else {
            out[key] = mergePatch(out[key] ?: JsonNull, value)
        }
    }
    return JsonObject(out)
}
