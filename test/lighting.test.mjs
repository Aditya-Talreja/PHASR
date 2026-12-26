import test from 'node:test';
import assert from 'node:assert/strict';
import { LightingTimeline, initialLighting, sampleLighting } from '../client/src/lighting.mjs';
import serverLighting from '../server/lighting.cjs';

test('server schedules changes, clamps strobe and stops immediately', () => {
  const initial = serverLighting.defaults();
  const strobe = serverLighting.updateLighting(initial, { mode: 'strobe', rate: 99 }, 1000);
  assert.equal(strobe.rate, 4);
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
 test('strobe limit cannot exceed 4 Hz', () => {
  const state = serverLighting.updateLighting(serverLighting.defaults(), { mode: 'strobe', rate: 5, maxStrobeHz: 5 }, 1000);
  assert.equal(state.maxStrobeHz, 4);
  assert.equal(state.rate, 4);
});
test('new patterns are deterministic and sweep varies by display slot', () => {
  const base = { ...initialLighting(), rgb: [255, 0, 0], accent: [0, 0, 255], brightness: 100 };
  for (const mode of ['fade', 'gradient', 'flicker', 'sweep']) {
    const state = { ...base, mode };
    assert.deepEqual(sampleLighting(state, 450, true, 2), sampleLighting(state, 450, true, 2));
    assert.ok(sampleLighting(state, 450, true, 2).every(v => v >= 0 && v <= 255));
    assert.deepEqual(sampleLighting({ ...state, blackout: true }, 450, true), [0, 0, 0]);
  }
  const sweep = { ...base, mode: 'sweep' };
  assert.notDeepEqual(sampleLighting(sweep, 0, true, 0), sampleLighting(sweep, 0, true, 1));
});

test('scheduled fades preserve continuity through rapid updates and blackout', () => {
  const t = new LightingTimeline();
  const base = { ...initialLighting(), brightness: 100, rgb: [255, 0, 0] };
  t.receive(base);
  assert.deepEqual(t.sample(0), [255, 0, 0]);
  t.receive({ ...base, version: 1, applyAt: 100, rgb: [0, 0, 255] });
  assert.deepEqual(t.sample(100), [255, 0, 0]);
  const middle = t.sample(200);
  t.receive({ ...base, version: 2, applyAt: 200, rgb: [0, 255, 0] });
  assert.deepEqual(t.sample(200), middle);
  assert.deepEqual(t.sample(450), [0, 255, 0]);
  t.receive({ ...base, version: 3, applyAt: 451, blackout: true });
  assert.deepEqual(t.sample(451), [0, 0, 0]);
});

test('server accepts new patterns and clamps accent colours', () => {
  const state = serverLighting.updateLighting(serverLighting.defaults(), {
    mode: 'gradient', accent: [-5, 128.5, 999]
  }, 1000);
  assert.equal(state.mode, 'gradient');
  assert.deepEqual(state.accent, [0, 129, 255]);
});

test('every desk mode is accepted and can be cycled in order', async () => {
  const { MODES } = await import('../client/src/lighting.mjs');
  let state = serverLighting.defaults();
  for (const mode of [...MODES, MODES[0]]) {
    state = serverLighting.updateLighting(state, { mode, blackout: false, paused: false }, 1000);
    assert.equal(state.mode, mode);
  }
  assert.equal(serverLighting.updateLighting(state, { mode: 'unknown' }, 1000), null);
});

test('pulse floor and transition settings are respected', () => {
  const base = { ...initialLighting(), mode: 'pulse', brightness: 100, rgb: [200, 0, 0], minBrightness: 25 };
  assert.deepEqual(sampleLighting(base, 0), [50, 0, 0]);
  const t = new LightingTimeline();
  t.receive({ ...base, mode: 'solid' });
  t.sample(0);
  t.receive({ ...base, mode: 'solid', rgb: [0, 0, 200], version: 1, applyAt: 100, transitionMs: 100, curve: 'linear' });
  assert.deepEqual(t.sample(150), [100, 0, 100]);
  assert.deepEqual(t.sample(200), [0, 0, 200]);
});

test('all modes retain a speed of 4 Hz', () => {
  let state = serverLighting.defaults();
  for (const mode of ['solid', 'pulse', 'cycle', 'fade', 'gradient', 'flicker', 'sweep', 'strobe']) {
    state = serverLighting.updateLighting(state, { mode, rate: 4 }, 1000);
    assert.equal(state.rate, 4);
  }
});
