import test from 'node:test';
import assert from 'node:assert/strict';
import { LightingTimeline, initialLighting, sampleLighting } from '../client/src/lighting.mjs';
import serverLighting from '../server/lighting.cjs';

test('server schedules changes, clamps strobe and stops immediately', () => {
  const initial = serverLighting.defaults();
  const strobe = serverLighting.updateLighting(initial, { mode: 'strobe', rate: 99 }, 1000);
  assert.equal(strobe.rate, 3);
  assert.equal(strobe.applyAt, 1180);
  assert.equal(strobe.epoch, 1180);
  const stop = serverLighting.updateLighting(strobe, { blackout: true }, 1050);
  assert.equal(stop.applyAt, 1050);
  assert.equal(stop.mode, 'solid');
  assert.equal(stop.blackout, true);
});

test('timeline schedules changes and cancels future output on blackout', () => {
  const timeline = new LightingTimeline();
  const base = initialLighting();
  timeline.receive(base);
  assert.equal(timeline.at(100).mode, 'solid');
  timeline.receive({ ...base, version: 1, mode: 'pulse', applyAt: 300 });
  assert.equal(timeline.at(200).mode, 'solid');
  timeline.receive({ ...base, version: 2, blackout: true, applyAt: 210 });
  assert.equal(timeline.at(400).blackout, true);
  timeline.receive({ ...base, version: 1, mode: 'pulse', applyAt: 300 });
  assert.equal(timeline.at(500).blackout, true);
});

test('output is black without a clock or explicit strobe consent', () => {
  const strobe = { ...initialLighting(), mode: 'strobe', brightness: 100, rgb: [255, 0, 0] };
  assert.deepEqual(sampleLighting(strobe, null, true), [0, 0, 0]);
  assert.deepEqual(sampleLighting(strobe, 0), [0, 0, 0]);
  assert.deepEqual(sampleLighting(strobe, 0, true), [255, 0, 0]);
  assert.deepEqual(sampleLighting(strobe, 500, true), [0, 0, 0]);
});

test('pause blacks out output and resume preserves the effect phase', () => {
  const playing = serverLighting.updateLighting(serverLighting.defaults(), { mode: 'pulse' }, 1000);
  const paused = serverLighting.updateLighting(playing, { paused: true }, 2000);
  const resumed = serverLighting.updateLighting(paused, { paused: false }, 4000);
  assert.deepEqual(sampleLighting(paused, 2500), [0, 0, 0]);
  assert.equal(resumed.epoch - playing.epoch, resumed.applyAt - paused.applyAt);
});

test('scheduled updates stay ordered when the lead time decreases', () => {
  const first = serverLighting.updateLighting(serverLighting.defaults(), { mode: 'pulse' }, 1000, 800);
  const next = serverLighting.updateLighting(first, { brightness: 50 }, 1010, 180);
  assert.equal(next.applyAt, first.applyAt);
  assert.equal(serverLighting.updateLighting(next, { blackout: true }, 1020, 800).applyAt, 1020);
});

 test('strobe caps effective frequency without losing the selected speed', () => {
  const base = { ...initialLighting(), brightness: 100, rgb: [255, 0, 0], epoch: 0, rate: 3, maxStrobeHz: 2 };
  const strobe = { ...base, mode: 'strobe' };
  assert.deepEqual(sampleLighting(strobe, 400, true), [0, 0, 0]);
  const pulse = serverLighting.updateLighting(strobe, { mode: 'pulse' }, 1000);
  assert.equal(pulse.rate, 3);
});
 test('strobe limit cannot exceed 3 Hz', () => {
  const state = serverLighting.updateLighting(serverLighting.defaults(), { mode: 'strobe', rate: 4, maxStrobeHz: 4 }, 1000);
  assert.equal(state.maxStrobeHz, 3);
  assert.equal(state.rate, 3);
});