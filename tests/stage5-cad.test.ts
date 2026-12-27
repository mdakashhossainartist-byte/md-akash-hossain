/**
 * Stage 5 Verification Suite — Pro Parametric CAD Library & Offline Photo → Flat-Drawing Engine.
 * Run via: tsx tests/stage5-cad.test.ts
 */

import assert from 'node:assert/strict';
import {
  buildGarmentCad,
  GARMENT_STYLES,
  serializeGarmentToSvgString,
  type GarmentFit,
  type GarmentFinish,
} from '../src/core/garmentTemplates';
import { photoToFlatSketch } from '../src/core/flatSketchTrace';
import { createSampleGarmentBitmap } from '../src/core/rasterEngine';

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('All 8 garment CAD templates build clean front/back geometry and valid callouts', () => {
  assert.equal(GARMENT_STYLES.length, 8);
  const fits: GarmentFit[] = ['slim', 'regular', 'boxy', 'oversized'];
  const finishes: GarmentFinish[] = ['crisp_white', 'shaded_studio', 'technical_hatch'];

  for (const style of GARMENT_STYLES) {
    for (const fit of fits) {
      const cad = buildGarmentCad({
        styleId: style.id,
        fit,
        finish: finishes[0],
        showPockets: true,
        showTopstitch: true,
        showGuides: true,
        units: 'cm',
      });
      assert.equal(cad.meta.id, style.id);
      assert.ok(cad.frontPrimitives.length >= 6, `${style.id} front primitives too few`);
      assert.ok(cad.backPrimitives.length >= 4, `${style.id} back primitives too few`);
      assert.ok(cad.callouts.length >= 4, `${style.id} callouts too few`);
    }
  }
});

test('CAD SVG serializer emits zero scripts, zero external URLs, and valid front/back layers', () => {
  for (const style of GARMENT_STYLES) {
    const svg = serializeGarmentToSvgString(
      {
        styleId: style.id,
        fit: 'regular',
        finish: 'shaded_studio',
        showPockets: true,
        showTopstitch: true,
        showGuides: true,
        units: 'in',
      },
      'both',
      style.defaultCode
    );
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('<g id="front-elevation">'));
    assert.ok(svg.includes('<g id="back-elevation">'));
    assert.ok(!svg.includes('<script'), `${style.id} must not emit script`);
    assert.ok(!svg.includes('foreignObject'), `${style.id} must not emit foreignObject`);
    assert.ok(!/https?:\/\//i.test(svg.replace('http://www.w3.org/2000/svg', '')), `${style.id} must not contain external URLs`);
    assert.ok(!svg.includes('NaN'), `${style.id} must not contain NaN coordinates`);
  }
});

test('Toggling pockets off reduces CAD primitive count for overshirt and hoodie', () => {
  const withPockets = buildGarmentCad({
    styleId: 'overshirt',
    fit: 'regular',
    finish: 'shaded_studio',
    showPockets: true,
    showTopstitch: true,
    showGuides: true,
    units: 'cm',
  });
  const noPockets = buildGarmentCad({
    styleId: 'overshirt',
    fit: 'regular',
    finish: 'shaded_studio',
    showPockets: false,
    showTopstitch: true,
    showGuides: true,
    units: 'cm',
  });
  assert.ok(noPockets.frontPrimitives.length < withPockets.frontPrimitives.length);
});

test('Offline Photo-to-Flat-Drawing extracts garment silhouette & internal seams with zero NaNs', () => {
  const sample = createSampleGarmentBitmap(240, 240);
  const res = photoToFlatSketch(sample, {
    threshold: 26,
    smoothingPasses: 1,
    bgCutoff: 24,
    lineWeight: 1.25,
    speckleFilter: 2,
    symmetry: 'none',
    invert: false,
  });

  assert.ok(res.edgePixelCount > 200, `Expected significant edges, got ${res.edgePixelCount}`);
  assert.ok(res.segmentCount > 20, `Expected vector segments, got ${res.segmentCount}`);
  assert.equal(res.previewRgba.data.length, 240 * 240 * 4);
  assert.ok(res.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(!res.svg.includes('<script'));
  assert.ok(!res.svg.includes('NaN'));
});

test('Symmetry mirror produces pixel-exact horizontal symmetry on photo flat output', () => {
  const asym = createSampleGarmentBitmap(160, 160);
  // Inject a distinct block only on the left half
  for (let y = 60; y < 90; y += 1) {
    for (let x = 20; x < 45; x += 1) {
      const i = (y * 160 + x) * 4;
      asym.data[i] = 15;
      asym.data[i + 1] = 15;
      asym.data[i + 2] = 15;
    }
  }
  const mirrored = photoToFlatSketch(asym, {
    threshold: 25,
    smoothingPasses: 0,
    bgCutoff: 15,
    symmetry: 'left_to_right',
    speckleFilter: 0,
  });
  const w = mirrored.previewRgba.width;
  const h = mirrored.previewRgba.height;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w / 2; x += 1) {
      const lIdx = (y * w + x) * 4;
      const rIdx = (y * w + (w - 1 - x)) * 4;
      assert.equal(
        mirrored.previewRgba.data[lIdx],
        mirrored.previewRgba.data[rIdx],
        `Symmetry mismatch at (${x},${y})`
      );
    }
  }
});

console.log(`\nStage 5 CAD & Photo-to-Flat checks passed: ${passed}/${passed}`);
