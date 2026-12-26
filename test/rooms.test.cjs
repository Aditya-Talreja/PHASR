const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');

async function startServer(t) {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, API_PORT: '0' }
  });
  let output = '';
  t.after(() => child.kill());
  const address = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Server startup timed out')), 5000);
    child.once('error', reject);
    child.once('exit', code => reject(Error('Server exited: ' + code)));
    child.stdout.on('data', chunk => {
      output += String(chunk);
      const match = output.match(/Luma API listening on (http:\/\/localhost:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  return address;
}
function connect(address, t) {
  const socket = io(address, { transports: ['websocket'], timeout: 3000, reconnection: false, autoConnect: false });
  t.after(() => socket.close());
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
    socket.connect();
  });
}
function emitAck(socket, event, payload) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}
function nextEvent(socket, event, matches = () => true) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, listener);
      reject(Error('Timed out waiting for ' + event));
    }, 3000);
    function listener(payload) {
      if (!matches(payload)) return;
      clearTimeout(timeout);
      socket.off(event, listener);
      resolve(payload);
    }
    socket.on(event, listener);
  });
}

test('clock probes return ordered monotonic server timestamps to multiple clients', async t => {
  const address = await startServer(t);
  const clients = await Promise.all([connect(address, t), connect(address, t)]);
  for (const socket of clients) {
    const t1 = performance.now();
    const { t2, t3 } = await emitAck(socket, 'clock:probe', {});
    const t4 = performance.now();
    assert.ok(Number.isFinite(t2) && t3 >= t2);
    assert.ok((t4 - t1) - (t3 - t2) >= 0);
  }
});

test('host schedules lighting for displays and strobe stays frequency limited', async t => {
  const address = await startServer(t);
  const host = await connect(address, t);
  const created = await emitAck(host, 'room:create', {});
  const display = await connect(address, t);
  await emitAck(display, 'room:join', { code: created.code, clientId: 'display-light-test', name: 'Test' });
  assert.equal((await emitAck(display, 'lighting:update', { brightness: 90 })).ok, false);
  const strobe = await emitAck(host, 'lighting:update', { mode: 'strobe', rate: 20 });
  assert.equal(strobe.ok, true);
  assert.equal(strobe.lighting.rate, 4);
  assert.equal(strobe.lighting.maxStrobeHz, 2);
  const received = nextEvent(display, 'lighting:state', payload => payload.lighting.mode === 'pulse');
  const result = await emitAck(host, 'lighting:update', { mode: 'pulse', rgb: [255, 0, 0] });
  assert.equal(result.ok, true);
  assert.deepEqual((await received).lighting, result.lighting);
  assert.equal(result.lighting.mode, 'pulse');
  assert.equal(result.lighting.version, 2);
  const stop = await emitAck(host, 'lighting:update', { blackout: true });
  assert.equal(stop.lighting.blackout, true);
  assert.equal(stop.lighting.mode, 'solid');
});

test('display RTT informs the shared scheduling lead', async t => {
  const address = await startServer(t);
  const host = await connect(address, t);
  const created = await emitAck(host, 'room:create', {});
  const display = await connect(address, t);
  await emitAck(display, 'room:join', { code: created.code, clientId: 'display-rtt-test', name: 'Phone' });
  const reported = nextEvent(host, 'room:status', status => status.displays[0]?.clockRtt === 420);
  display.emit('display:clock', 420);
  const status = await reported;
  assert.equal(status.leadMs, 480);
  const probe = await emitAck(host, 'clock:probe', {});
  const result = await emitAck(host, 'lighting:update', { mode: 'pulse' });
  assert.ok(result.lighting.applyAt >= probe.t3 + 480);
});

test('host creates an invite code, displays join and reconnect in the room', async t => {
  const address = await startServer(t);
  const host = await connect(address, t);
  const created = await emitAck(host, 'room:create', { name: 'Room' });
  assert.equal(created.ok, true);
  assert.match(created.code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(created.status.displayCount, 0);

  const display = await connect(address, t);
  const clientId = 'display-test-123456';
  const joinedStatus = nextEvent(host, 'room:status');
  const joined = await emitAck(display, 'room:join', { code: created.code.toLowerCase(), clientId, name: 'Desk laptop' });
  assert.equal(joined.ok, true);
  assert.equal(joined.status.displayCount, 1);
  assert.equal((await joinedStatus).displays[0].name, 'Desk laptop');

  display.disconnect();
  const reconnectStatus = nextEvent(host, 'room:status', status => status.displayCount === 0);
  assert.equal((await reconnectStatus).displays[0].online, false);
  const reconnected = new Promise(resolve => display.once('connect', resolve));
  display.connect();
  await reconnected;
  const onlineAgain = nextEvent(host, 'room:status', status => status.displayCount === 1);
  const resumed = await emitAck(display, 'room:join', { code: created.code, clientId, name: 'Desk laptop' });
  assert.equal(resumed.ok, true);
  assert.equal((await onlineAgain).displayCount, 1);

  host.disconnect();
  const hostLost = nextEvent(display, 'room:status', status => !status.hostConnected);
  assert.equal((await hostLost).hostConnected, false);
  const hostConnected = new Promise(resolve => host.once('connect', resolve));
  host.connect();
  await hostConnected;
  const hostRestored = nextEvent(display, 'room:status', status => status.hostConnected);
  const hostResume = await emitAck(host, 'room:resume-host', { code: created.code, token: created.token });
  assert.equal(hostResume.ok, true);
  assert.equal((await hostRestored).hostConnected, true);

  const ended = nextEvent(display, 'room:ended');
  const closed = await emitAck(host, 'room:end', {});
  assert.equal(closed.ok, true);
  assert.equal((await ended).code, created.code);
  const newRoom = await emitAck(display, 'room:create', { name: 'New room' });
  assert.equal(newRoom.ok, true, 'a former display can host after the room ends');
});

test('invalid invitation code cannot join a room', async t => {
  const address = await startServer(t);
  const display = await connect(address, t);
  const result = await emitAck(display, 'room:join', { code: 'ABC123', clientId: 'display-test-123456', name: 'Test' });
  assert.equal(result.ok, false);
  assert.match(result.error, /Room not found/);
});
