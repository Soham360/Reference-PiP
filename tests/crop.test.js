import assert from "node:assert/strict";
import test from "node:test";
import { cropGeometry } from "../extension/crop.js";

// Use a fixed page size so each test can vary the selection or screenshot size.
const viewport = { viewportWidth: 1000, viewportHeight: 600 };

test("Retina dimensions are applied to all four selection edges", () => {
  const region = { ...viewport, left: 12.25, top: 6.5, width: 50.5, height: 25 };
  assert.deepEqual(cropGeometry(region, 2000, 1200), {
    x: 24, y: 13, w: 102, h: 50, outputWidth: 102, outputHeight: 50,
  });
});

test("large crops keep their aspect ratio while staying within the viewer limit", () => {
  const region = { ...viewport, left: 0, top: 0, width: 1000, height: 600 };
  const result = cropGeometry(region, 5000, 3000);
  assert.equal(result.outputWidth, 3200);
  assert.equal(result.outputHeight, 1920);
});

test("reversed, non-finite and out-of-bounds geometry cannot create a canvas", () => {
  const region = { ...viewport, left: 12, top: 12, width: 20, height: 20 };
  for (const invalid of [{ width: -1 }, { left: NaN }, { left: 2000 }]) {
    assert.throws(() => cropGeometry({ ...region, ...invalid }, 2000, 1200));
  }
});

test("the captured viewport bounds clip a selection at the edges", () => {
  const region = { ...viewport, left: -4, top: 590, width: 15, height: 40 };
  assert.deepEqual(cropGeometry(region, 2000, 1200), {
    x: 0, y: 1180, w: 22, h: 20, outputWidth: 22, outputHeight: 20,
  });
});
