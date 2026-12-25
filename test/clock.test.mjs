import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSample, ClockEstimate } from '../client/src/clock.mjs';

test('four timestamps account for server processing and estimate offset', () => {
  assert.deepEqual(calculateSample(100, 1110, 1114, 124), { rtt: 20, offset: 1000 });
  assert.equal(calculateSample(100, 1110, 1114, 102), null);
  assert.equal(calculateSample(100, NaN, 1114, 124), null);
  assert.equal(calculateSample(100, 1114, 1110, 124), null);
});

test('estimator waits for samples, favors low RTT and resets', () => {
  const clock = new ClockEstimate();
  assert.equal(clock.now(100), null);
  clock.add({ rtt: 10, offset: 1000 }, 10);
  clock.add({ rtt: 80, offset: 1100 }, 20);
  assert.equal(clock.now(20), null);
  clock.add({ rtt: 5, offset: 1000 }, 30);
  clock.add({ rtt: 50, offset: 1000 }, 40);
  assert.equal(clock.now(100), 1100);
  assert.equal(clock.status().phase, 'synced');
  assert.equal(clock.status().rtt, 5);
  clock.reset();
  assert.equal(clock.status().phase, 'syncing');
  assert.equal(clock.now(100), null);
});

test('old low-latency samples expire from the rolling window', () => {
  const clock = new ClockEstimate();
  clock.add({ rtt: 1, offset: 0 }, 0);
  for (let i = 1; i <= 4; i++) clock.add({ rtt: 20, offset: 10 }, i * 31000);
  assert.equal(clock.status().rtt, 20);
  assert.ok(clock.now(124000) > 124000);
});

test('tracks bounded clock drift while rejecting delayed probes', () => {
  const clock = new ClockEstimate();
  for (let t = 0; t <= 100000; t += 2000) {
    const delayed = t % 6000 === 2000;
    clock.add({ rtt: delayed ? 90 : 4, offset: 700 + t * .00008 + (delayed ? 35 : 0) }, t);
    clock.now(t);
  }
  assert.ok(Math.abs(clock.status().driftPpm - 80) < 3);
  assert.ok(Math.abs(clock.now(102000) - (102000 + 700 + 102000 * .00008)) < 1);
});

test('corrections slew without moving the shared clock backwards', () => {
  const clock = new ClockEstimate();
  for (let t = 0; t < 4; t++) clock.add({ rtt: 2, offset: 1000 }, t);
  const before = clock.now(10);
  for (let t = 121000; t < 121004; t++) clock.add({ rtt: 2, offset: 500 }, t);
  const after = clock.now(121004);
  const next = clock.now(121014);
  assert.ok(after > before);
  assert.ok(next >= after);
  assert.ok(next - after <= 10.2 + 1e-8);
});
