// An entity's posed world transform at `t`, from the renderer's own pose
// code: records built as the viewer builds them (the authored transform,
// the behaviors from `makeBehavior`), each posed by `posedLocal` with one
// pose context for the time, and composed through the posed parents by
// three's scene graph. The crowd tests hand it to `crowdAt` as `frame`;
// crowd.test.mjs checks it against every `posed_origin` assertion of the
// motion outcomes first.
import * as THREE from 'three';
import { makeBehavior, posedLocal, poseContext } from '../src/render.js';

/**
 * @param {{entities: any[]}} world
 * @param {number|string} key the entity's id, or its name
 * @param {number} t
 * @returns {number[]} sixteen numbers, column-major
 */
export function posedFrame(world, key, t) {
  const scene = new THREE.Scene();
  const byId = new Map(), byName = new Map(), records = [];
  for (const def of world.entities) {
    const tr = def.transform || {};
    const obj = new THREE.Object3D();
    obj.position.set(...(tr.position || [0, 0, 0]));
    obj.rotation.set(...(tr.rotation_degrees || [0, 0, 0]).map(THREE.MathUtils.degToRad), 'XYZ');
    obj.scale.set(...(tr.scale || [1, 1, 1]));
    const rec = {
      def, object: obj, material: null, light: null,
      base: { position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone(),
        emissive: null, emissiveIntensity: 0, lightIntensity: 0, opacity: 1 },
      behaviors: [], mods: [], resetPosition: false, resetRotation: false, resetScale: false, triggers: [], anim: null,
    };
    records.push(rec);
    byId.set(String(def.id), rec);
    byName.set(def.name, rec);
  }
  for (const rec of records) {
    const parent = rec.def.parent != null ? byId.get(String(rec.def.parent)) : null;
    (parent ? parent.object : scene).add(rec.object);
  }
  for (const rec of records) {
    for (const b of rec.def.behaviors || []) {
      const fn = makeBehavior(b, /** @type {any} */ (rec), byName, byId);
      if (fn) rec.behaviors.push(fn);
    }
  }
  const ctx = poseContext();
  const poses = records.map((rec) => posedLocal(/** @type {any} */ (rec), t, ctx));
  records.forEach((rec, i) => {
    rec.object.position.copy(poses[i].position);
    rec.object.quaternion.copy(poses[i].quaternion);
    rec.object.scale.copy(poses[i].scale);
  });
  scene.updateMatrixWorld(true);
  const rec = typeof key === 'string' ? byName.get(key) : byId.get(String(key));
  return [...rec.object.matrixWorld.elements];
}
