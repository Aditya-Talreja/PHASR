const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const port = Number(process.env.PORT || 3000);
const root = path.join(__dirname, 'public');
const started = Date.now();
let state = { rgb: [80, 110, 255], brightness: 100, mode: 'solid', rate: 1, blackout: false, preset: 'none', epoch: started, applyAt: started, revision: 0 };
const clients = new Set();
const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/clock') return send(res, 200, { now: Date.now() });
  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    clients.add(res);
    res.write(`data: ${JSON.stringify({ state, now: Date.now(), clients: clients.size })}\n\n`);
    broadcast();
    req.on('close', () => { clients.delete(res); broadcast(); });
    return;
  }
  if (url.pathname === '/api/state' && req.method === 'POST') {
    // Reject cross-origin browser requests. This console is intended for a trusted LAN.
    if (req.headers.origin) {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, { error: 'Origin rejected' });
      } catch { return send(res, 403, { error: 'Origin rejected' }); }
    }
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      try {
        const patch = JSON.parse(body);
        const clamp = (n, a, b) => Math.max(a, Math.min(b, Number(n)));
        const next = { ...state };
        if (Array.isArray(patch.rgb) && patch.rgb.length === 3 && patch.rgb.every(Number.isFinite)) next.rgb = patch.rgb.map(n => Math.round(clamp(n, 0, 255)));
        if (Number.isFinite(patch.brightness)) next.brightness = clamp(patch.brightness, 0, 100);
        if (Number.isFinite(patch.rate)) next.rate = clamp(patch.rate, 0.25, 3);
        if (['solid', 'pulse', 'strobe', 'cycle'].includes(patch.mode)) next.mode = patch.mode;
        if (typeof patch.blackout === 'boolean') next.blackout = patch.blackout;
        if (typeof patch.preset === 'string') next.preset = patch.preset.slice(0, 20);
        // Blackout takes priority over the normal scheduling buffer.
        next.applyAt = Date.now() + (patch.blackout === true ? 0 : 180);
        // Keep the effect phase stable while mixing color or intensity.
        if (next.mode !== state.mode || next.rate !== state.rate) next.epoch = next.applyAt;
        next.revision = state.revision + 1;
        state = next;
        broadcast();
        send(res, 200, { state });
      } catch { send(res, 400, { error: 'Invalid request' }); }
    });
    return;
  }
  const files = {
    '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
    '/engine.mjs': ['engine.mjs', 'text/javascript'], '/style.css': ['style.css', 'text/css']
  };
  const file = files[url.pathname];
  if (!file || req.method !== 'GET') return send(res, 404, { error: 'Not found' });
  fs.readFile(path.join(root, file[0]), (err, data) => err ? send(res, 500, { error: 'File unavailable' }) : send(res, 200, data, file[1]));
});
function broadcast() {
  const message = `data: ${JSON.stringify({ state, now: Date.now(), clients: clients.size })}\n\n`;
  for (const client of clients) client.write(message);
}
setInterval(() => { for (const client of clients) client.write(': heartbeat\n\n'); }, 15000).unref();
server.listen(port, '0.0.0.0', () => {
  const listeningPort = server.address().port;
  console.log(`Luma console: http://localhost:${listeningPort}`);
  for (const interfaces of Object.values(os.networkInterfaces())) for (const item of interfaces || []) {
    if (item.family === 'IPv4' && !item.internal) console.log(`LAN access: http://${item.address}:${listeningPort}`);
  }
});
