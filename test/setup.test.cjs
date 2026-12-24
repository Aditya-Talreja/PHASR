const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');

test('Milestone 1 server exposes health and accepts a Socket.IO client', async t => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, API_PORT: '0' }
  });
  let output = '';
  let socket;
  t.after(() => {
    socket?.close();
    child.kill();
  });
  const address = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Server startup timed out')), 5000);
    child.once('error', reject);
    child.once('exit', code => reject(Error('Server exited: ' + code)));
    child.stdout.on('data', chunk => {
      output += String(chunk);
      const match = output.match(/Luma API listening on (http:\/\/localhost:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    child.stderr.on('data', chunk => { output += String(chunk); });
  });
  const healthResponse = await fetch(address + '/health');
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { status: 'ok', service: 'luma-sync', rooms: 0 });
  socket = io(address, { transports: ['websocket'], timeout: 3000, reconnection: false });
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  assert.equal(socket.connected, true);
});
