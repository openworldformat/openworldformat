// Light calibration: the brightness the reference renderer gives a light,
// against the calibration written out here (render.js, above
// DIRECTIONAL_LUX). A directional light of 10 000 lux is intensity 1, and
// its brightness is its lux over that, all the way down: 0 lux adds no
// light (a sun below the horizon). Point and spot lights go lumens →
// candela (÷ 4π, or ÷ the outer cone's solid angle), then ÷ 10 000.
// render.js imports three.js, which node loads without a renderer: only
// the light objects are built here.

import test from "node:test";
import assert from "node:assert/strict";
import { createLight } from "../src/render.js";

const LUX_AT_ONE = 10000;
// One exposure for every light, as a factor (the calibration multiplies by
// it, and x / 10000 can differ from x * (1 / 10000) in the last bit).
const EXPOSURE = 1 / LUX_AT_ONE;
const at = [0, 0, 0];

const directional = (intensity) =>
  createLight(intensity === undefined ? { light_type: "directional" } : { light_type: "directional", intensity }, at).intensity;

test("a directional light's brightness is its lux over 10 000, with no floor", () => {
  assert.equal(directional(0), 0);
  assert.equal(directional(50), 0.005);
  assert.equal(directional(10000), 1);
  assert.equal(directional(25000), 2.5);
});

// A light that leaves out `intensity` has 1 000 in its own unit, the
// schema's default (spec/world.md "Conventions"): 1 000 lux for a
// directional light, 1 000 lumens for a point or a spot light, converted
// as any other value is. `null` reads as absent.
test("a light with no intensity has 1 000 in its unit", () => {
  const cone = (theta) => 2 * Math.PI * (1 - Math.cos(theta / 2));
  for (const absent of [{}, { intensity: null }]) {
    assert.equal(createLight({ light_type: "directional", ...absent }, at).intensity, 0.1);
    // No light_type at all is a directional light too.
    assert.equal(createLight({ ...absent }, at).intensity, 0.1);
    assert.equal(createLight({ light_type: "point", ...absent }, at).intensity, 1000 / (4 * Math.PI) * EXPOSURE);
    assert.equal(createLight({ light_type: "spot", ...absent }, at).intensity, 1000 / cone(0.5) * EXPOSURE);
    assert.equal(createLight({ light_type: "spot", outer_angle: 1, ...absent }, at).intensity, 1000 / cone(1) * EXPOSURE);
  }
});

// A reader draws an intensity below 0 as 0, no light; the document keeps
// the value as written.
test("a light with an intensity below 0 is drawn as 0", () => {
  for (const intensity of [-1, -0.0001, -25000]) {
    for (const def of [
      { light_type: "directional", intensity },
      { intensity },
      { light_type: "point", intensity },
      { light_type: "spot", intensity },
      { light_type: "spot", intensity, outer_angle: 1 },
    ]) {
      assert.equal(createLight(def, at).intensity, 0, JSON.stringify(def));
      assert.equal(def.intensity, intensity, "the definition keeps its value");
    }
  }
});

test("point and spot lights go lumens → candela, then by the one exposure", () => {
  const point = (intensity) => createLight({ light_type: "point", intensity }, at).intensity;
  assert.equal(point(0), 0);
  assert.equal(point(50), 50 / (4 * Math.PI) * EXPOSURE);
  assert.equal(point(4000), 4000 / (4 * Math.PI) * EXPOSURE);

  const spot = (intensity, outer_angle) => createLight({ light_type: "spot", intensity, outer_angle }, at).intensity;
  const cone = (theta) => 2 * Math.PI * (1 - Math.cos(theta / 2));
  assert.equal(spot(0, 1), 0);
  assert.equal(spot(50, 1), 50 / cone(1) * EXPOSURE);
  assert.equal(spot(4000, 0.8), 4000 / cone(0.8) * EXPOSURE);
});
