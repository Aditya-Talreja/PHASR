const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const http = require('node:http');
const { performance } = require('node:perf_hooks');
const { Server } = require('socket.io');
const lighting = require('./lighting.cjs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: false },
  transports: ['websocket', 'polling']
});
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const reconnectWindowMs = 30_000;
const port = Number(process.env.PORT || process.env.API_PORT || 3001);
const webBuild = path.join(__dirname, '..', 'dist');

function newCode() {
  let code;
  do {
    code = Array.from(crypto.randomBytes(6), byte => alphabet[byte % alphabet.length]).join('');
  } while (rooms.has(code));
  return code;
}
function channel(code) { return 'room:' + code; }
function sendAck(ack, value) {
  if (typeof ack === 'function') ack(value);
}
function snapshot(room) {
  const displays = [...room.clients.values()].map(client => ({
    name: client.name,
    online: Boolean(client.socketId),
    fullscreen: Boolean(client.socketId && client.fullscreen),
    clockRtt: client.socketId ? client.clockRtt ?? null : null
  }));
  return {
    code: room.code,
    hostConnected: Boolean(room.hostId),
    lighting: room.lighting,
    leadMs: schedulingLead(room),
    displayCount: displays.filter(client => client.online).length,
    displays
  };
}
function schedulingLead(room) {
  const worst = Math.max(0, ...[...room.clients.values()].filter(c => c.socketId).map(c => c.clockRtt || 0));
  return Math.min(1200, Math.max(180, Math.ceil(worst + 60)));
}
function broadcastRoom(room) {
  io.to(channel(room.code)).emit('room:status', snapshot(room));
}
function clearClientTimer(client) {
  if (client.timer) clearTimeout(client.timer);
  client.timer = null;
}
function disposeRoom(room, reason = 'The host ended this room.') {
  io.to(channel(room.code)).emit('room:ended', { code: room.code, reason });
  const socketIds = [room.hostId, ...[...room.clients.values()].map(client => client.socketId)];
  for (const id of socketIds) {
    const member = io.sockets.sockets.get(id);
    if (!member || member.data.roomCode !== room.code) continue;
    member.leave(channel(room.code));
    member.data.roomCode = null;
    member.data.role = null;
    member.data.clientId = null;
  }
  for (const client of room.clients.values()) clearClientTimer(client);
  if (room.hostTimer) clearTimeout(room.hostTimer);
  rooms.delete(room.code);
}
function detachClient(room, clientId) {
  const client = room.clients.get(clientId);
  if (!client) return;
  clearClientTimer(client);
  room.clients.delete(clientId);
  broadcastRoom(room);
}
function lanAddresses() {
  const addresses = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if (item.family === 'IPv4' && !item.internal) addresses.push(item.address);
    }
  }
  return [...new Set(addresses)];
}

app.get('/health', (_request, response) => {
  response.json({ status: 'ok', service: 'luma-sync', rooms: rooms.size });
});
app.get('/api/info', (_request, response) => {
  response.json({ addresses: process.env.RENDER ? [] : lanAddresses(), webPort: Number(process.env.WEB_PORT || 5173) });
});
// The development server serves the client separately. Hosted deployments use this build.
if (fs.existsSync(path.join(webBuild, 'index.html'))) app.use(express.static(webBuild));

io.on('connection', socket => {
  socket.on('clock:probe', (_payload, ack) => {
    const t2 = performance.now();
    const t3 = performance.now();
    sendAck(ack, { t2, t3 });
  });

  socket.on('room:create', (payload = {}, ack) => {
    if (socket.data.roomCode) {
      sendAck(ack, { ok: false, error: 'Leave the current room before creating another.' });
      return;
    }
    const code = newCode();
    const token = crypto.randomBytes(24).toString('base64url');
    const room = {
      code, hostId: socket.id, hostToken: token, hostTimer: null,
      clients: new Map(), createdAt: Date.now(), lighting: lighting.defaults(),
      label: typeof payload.name === 'string' ? payload.name.slice(0, 32) : 'Luma room'
    };
    rooms.set(code, room);
    socket.join(channel(code));
    socket.data.roomCode = code;
    socket.data.role = 'host';
    sendAck(ack, { ok: true, code, token, status: snapshot(room) });
    broadcastRoom(room);
  });

  socket.on('room:resume-host', ({ code, token } = {}, ack) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.hostToken !== token || (room.hostId && room.hostId !== socket.id)) {
      sendAck(ack, { ok: false, error: 'The host room could not be resumed.' });
      return;
    }
    if (room.hostTimer) clearTimeout(room.hostTimer);
    room.hostTimer = null;
    room.hostId = socket.id;
    socket.join(channel(room.code));
    socket.data.roomCode = room.code;
    socket.data.role = 'host';
    sendAck(ack, { ok: true, code: room.code, status: snapshot(room) });
    broadcastRoom(room);
  });

  socket.on('room:join', ({ code, clientId, name } = {}, ack) => {
    if (socket.data.role === 'host') {
      sendAck(ack, { ok: false, error: 'End the hosted room before joining another.' });
      return;
    }
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) {
      sendAck(ack, { ok: false, error: 'Room not found. Check the code and try again.' });
      return;
    }
    if (typeof clientId !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(clientId)) {
      sendAck(ack, { ok: false, error: 'This display needs a valid client identity.' });
      return;
    }
    const previousCode = socket.data.roomCode;
    if (previousCode && (previousCode !== normalized || socket.data.clientId !== clientId)) {
      const previousRoom = rooms.get(previousCode);
      if (previousRoom && socket.data.role === 'display') detachClient(previousRoom, socket.data.clientId);
      socket.leave(channel(previousCode));
    }
    let client = room.clients.get(clientId);
    if (!client) {
      const used = new Set([...room.clients.values()].map(c => c.slot));
      let slot = 1;
      while (used.has(slot)) slot++;
      client = { clientId, slot, socketId: null, name: '', timer: null };
    }
    clearClientTimer(client);
    client.socketId = socket.id;
    client.name = typeof name === 'string' && name.trim() ? name.trim().slice(0, 24) : 'Display';
    room.clients.set(clientId, client);
    socket.join(channel(normalized));
    socket.data.roomCode = normalized;
    socket.data.role = 'display';
    socket.data.clientId = clientId;
    sendAck(ack, { ok: true, code: normalized, displaySlot: client.slot, status: snapshot(room) });
    broadcastRoom(room);
  });

  socket.on('room:leave', (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (room && socket.data.role === 'display') {
      detachClient(room, socket.data.clientId);
      socket.leave(channel(room.code));
    }
    socket.data.roomCode = null;
    socket.data.role = null;
    sendAck(ack, { ok: true });
  });

  socket.on('room:end', (_payload, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: 'Only the host can end this room.' });
      return;
    }
    disposeRoom(room);
    socket.leave(channel(room.code));
    socket.data.roomCode = null;
    socket.data.role = null;
    sendAck(ack, { ok: true });
  });

  socket.on('lighting:update', (patch, ack) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.hostId !== socket.id) {
      sendAck(ack, { ok: false, error: 'Only the host can control lighting.' });
      return;
    }
    const next = lighting.updateLighting(room.lighting, patch, performance.now(), schedulingLead(room));
    if (!next) { sendAck(ack, { ok: false, error: 'Invalid lighting update.' }); return; }
    room.lighting = next;
    io.to(channel(room.code)).emit('lighting:state', { code: room.code, lighting: next });
    sendAck(ack, { ok: true, lighting: next });
  });

  socket.on('display:fullscreen', value => {
    const room = rooms.get(socket.data.roomCode);
    const client = room?.clients.get(socket.data.clientId);
    if (socket.data.role !== 'display' || client?.socketId !== socket.id || typeof value !== 'boolean') return;
    if (Boolean(client.fullscreen) === value) return;
    client.fullscreen = value;
    broadcastRoom(room);
  });

  socket.on('display:clock', value => {
    const room = rooms.get(socket.data.roomCode);
    const client = room?.clients.get(socket.data.clientId);
    if (socket.data.role !== 'display' || client?.socketId !== socket.id) return;
    const rtt = Number.isFinite(value) && value >= 0 && value <= 2000 ? Math.round(value) : null;
    const previous = client.clockRtt;
    client.clockRtt = rtt;
    const now = performance.now();
    if (previous === rtt) return;
    if (previous != null && rtt != null && Math.abs(rtt - (client.reportedRtt ?? previous)) < 15
        && now - (client.reportedAt ?? 0) < 10000) return;
    client.reportedRtt = rtt;
    client.reportedAt = now;
    broadcastRoom(room);
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    if (socket.data.role === 'host' && room.hostId === socket.id) {
      room.hostId = null;
      room.lighting = lighting.updateLighting(room.lighting, { blackout: true }, performance.now());
      io.to(channel(room.code)).emit('lighting:state', { code: room.code, lighting: room.lighting });
      room.hostTimer = setTimeout(() => {
        if (rooms.get(room.code) === room && !room.hostId) disposeRoom(room, 'The host disconnected.');
      }, reconnectWindowMs);
      room.hostTimer.unref?.();
      broadcastRoom(room);
    } else if (socket.data.role === 'display') {
      const client = room.clients.get(socket.data.clientId);
      if (!client || client.socketId !== socket.id) return;
      client.socketId = null;
      client.fullscreen = false;
      client.clockRtt = null;
      client.timer = setTimeout(() => {
        if (rooms.get(room.code) === room && !client.socketId) detachClient(room, client.clientId);
      }, reconnectWindowMs);
      client.timer.unref?.();
      broadcastRoom(room);
    }
  });
});

server.listen(port, '0.0.0.0', () => {
  const listeningPort = server.address().port;
  console.log(`Luma API listening on http://localhost:${listeningPort}`);
  for (const address of lanAddresses()) console.log(`LAN API: http://${address}:${listeningPort}`);
});
