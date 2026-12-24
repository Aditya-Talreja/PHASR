import test from 'node:test';
import assert from 'node:assert/strict';
import { hueRotate, sampleColor } from '../public/engine.mjs';

const base = { rgb: [255, 0, 0], brightness: 100, blackout: false, mode: 'solid', rate: 1, epoch: 1000 };

test('solid output respects intensity and blackout', () => {
  assert.deepEqual(sampleColor(base, 2000), [255, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, brightness: 50 }, 2000), [128, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, blackout: true }, 2000), [0, 0, 0]);
});
test('pulse and strobe use the shared epoch', () => {
  assert.deepEqual(sampleColor({ ...base, mode: 'pulse' }, 1000), [0, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, mode: 'pulse' }, 1500), [255, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, mode: 'strobe' }, 1100), [255, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, mode: 'strobe' }, 1300), [0, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, mode: 'strobe' }, 2100), [255, 0, 0]);
});
test('hue rotation preserves neutral colors and cycles primaries', () => {
  assert.deepEqual(hueRotate([80, 80, 80], .4), [80, 80, 80]);
  assert.deepEqual(sampleColor({ ...base, mode: 'cycle' }, 1000), [255, 0, 0]);
  assert.deepEqual(sampleColor({ ...base, mode: 'cycle' }, 1333.333333), [0, 255, 0]);
});
