const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');

test('server serves the desk and broadcasts scheduled state', async t => {
  const child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: '0' } });
  t.after(() => child.kill());
  const address = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Server startup timed out')), 5000);
    child.once('error', reject);
    child.once('exit', code => reject(Error('Server exited: ' + code)));
    child.stdout.on('data', chunk => {
      const match = String(chunk).match(/http:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
  });
  const post = body => fetch(address + '/api/state', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  for (const path of ['/', '/app.js', '/engine.mjs', '/style.css', '/api/clock']) {
    assert.equal((await fetch(address + path)).status, 200, path);
  }
  const stream = await fetch(address + '/api/events');
  const reader = stream.body.getReader();
  t.after(() => reader.cancel());
  const first = await reader.read();
  assert.match(new TextDecoder().decode(first.value), /data:/);
  const start = Date.now();
  const { state: a } = await (await post({ rgb: [300, -1, 42], mode: 'pulse', rate: 20 })).json();
  assert.deepEqual(a.rgb, [255, 0, 42]);
  assert.equal(a.rate, 3);
  assert.ok(a.applyAt >= start + 180);
  assert.equal(a.epoch, a.applyAt);
  const { state: b } = await (await post({ brightness: 40 })).json();
  assert.equal(b.epoch, a.epoch, 'mixing preserves effect phase');
  const { state: c } = await (await post({ blackout: true })).json();
  assert.ok(c.applyAt <= Date.now());
  assert.equal(c.blackout, true);
  assert.ok(c.revision > b.revision);
  const rejected = await fetch(address + '/api/state', {
    method: 'POST', headers: { Origin: 'https://example.org' }, body: '{}'
  });
  assert.equal(rejected.status, 403);
  let events = '';
  while (!events.includes('"revision":' + c.revision)) {
    const chunk = await reader.read();
    assert.equal(chunk.done, false);
    events += new TextDecoder().decode(chunk.value);
  }
});
