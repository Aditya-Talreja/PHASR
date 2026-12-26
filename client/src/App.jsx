import { EndRoomButton } from './components/EndRoomButton.jsx';
import { ConnectedDisplaysCard } from './components/ConnectedDisplaysCard.jsx';
import { PageTransition } from './components/PageTransition.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { startClockSync } from './clock.mjs';
import { LightingTimeline } from './lighting.mjs';
import { LightingDesk } from './components/LightingDesk.jsx';
import { LightOutput } from './components/LightOutput.jsx';
import ChromaticFluid from './components/ChromaticFluid.tsx';
import { CreateRoomPage } from './pages/CreateRoomPage.jsx';
import { JoinRoomPage } from './pages/JoinRoomPage.jsx';

const HOST_SESSION_KEY = 'luma.host-session.v1';
const DISPLAY_SESSION_KEY = 'luma.display-session.v1';
const readSession = key => {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; }
};
const saveSession = (key, value) => sessionStorage.setItem(key, JSON.stringify(value));
const clearSession = key => sessionStorage.removeItem(key);
const makeClientId = () => globalThis.crypto?.randomUUID?.() ||
  'display-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const initialCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
const initialHost = readSession(HOST_SESSION_KEY);
const initialDisplay = readSession(DISPLAY_SESSION_KEY);
const entryView = () => location.hash === '#/create' ? 'create' : location.hash === '#/join' ? 'join' : location.hash === '#/rooms' ? 'rooms' : location.hash === '#/controls' ? 'controls' : 'home';
const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export default function App() {
  const [navSection, setNavSection] = useState('room');
  const [status, setStatus] = useState('Connecting');
  const [view, setView] = useState(initialCode ? 'join' : initialHost ? 'host' : initialDisplay ? 'display' : entryView());
  const [roomCode, setRoomCode] = useState(initialCode || initialHost?.code || initialDisplay?.code || '');
  const [room, setRoom] = useState(initialHost ? { role: 'host', code: initialHost.code } :
    initialDisplay ? { role: 'display', code: initialDisplay.code } : null);
  const [roomStatus, setRoomStatus] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [displayName, setDisplayName] = useState('Display');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [clockStatus, setClockStatus] = useState({ phase: 'offline', rtt: null });
  const clockStatusRef = useRef(clockStatus);
  const [fullscreen, setFullscreen] = useState(false);
  const [displaySlot, setDisplaySlot] = useState(0);
  const [calibration, setCalibration] = useState(() => {
    try { const value = localStorage.getItem('phasr.display-level'); return value === null ? 100 : Math.max(10, Math.min(100, Number(value) || 100)); }
    catch { return 100; }
  });
  function calibrate(value) {
    setCalibration(value);
    try { localStorage.setItem('phasr.display-level', String(value)); } catch {}
  }
  const [outputOpen, setOutputOpen] = useState(false);
  const socketRef = useRef(null);
  const clockRef = useRef(null);
  const outputRef = useRef(null);
  const timeline = useRef(null);
  if (!timeline.current) timeline.current = new LightingTimeline();
  const roomRef = useRef(room);
  function navigateEntry(page) {
    const hash = page === 'home' ? '' : '#/' + page;
    history.pushState(null, '', location.pathname + hash);
    setError('');
    setView(page);
  }
  useEffect(() => {
    function onHistory() {
      if (roomRef.current) {
        history.replaceState(null, '', location.pathname);
        return;
      }
      setError('');
      setView(new URLSearchParams(location.search).has('room') ? 'join' : entryView());
    }
    window.addEventListener('popstate', onHistory);
    window.addEventListener('hashchange', onHistory);
    return () => {
      window.removeEventListener('popstate', onHistory);
      window.removeEventListener('hashchange', onHistory);
    };
  }, []);
  roomRef.current = room;

  useEffect(() => {
    fetch('/api/info').then(response => response.json()).then(info => {
      const list = info.addresses || [];
      setAddresses(list);
      const here = location.hostname;
      setSelectedAddress(isLoopback ? list[0] || here : here);
    }).catch(() => setError('Could not read the host network address.'));
  }, []);

  useEffect(() => {
    const socket = io({
      autoConnect: true,
      reconnection: true,
      transports: ['websocket', 'polling']
    });
    socketRef.current = socket;
    const clock = startClockSync(socket, next => {
      clockStatusRef.current = next;
      setClockStatus(next);
      if (socket.connected && roomRef.current?.role === 'display') {
        socket.emit('display:clock', next.phase === 'synced' ? next.rtt : null);
      }
    });
    clockRef.current = clock;
    const connected = () => {
      setStatus('Server connected');
      const host = readSession(HOST_SESSION_KEY);
      const display = readSession(DISPLAY_SESSION_KEY);
      if (host) {
        socket.emit('room:resume-host', host, response => {
          if (!response?.ok) {
            clearSession(HOST_SESSION_KEY);
            setRoom(null);
            setView('home');
            setError(response?.error || 'The room has expired.');
            return;
          }
          setRoom({ role: 'host', code: response.code });
          setRoomCode(response.code);
          setRoomStatus(response.status);
          history.replaceState(null, '', location.pathname);
      setView('host');
        });
      } else if (display) {
        socket.emit('room:join', display, response => {
          if (!response?.ok) {
            clearSession(DISPLAY_SESSION_KEY);
            setRoom(null);
            setView('join');
            setError(response?.error || 'Could not reconnect to the room.');
            return;
          }
          setDisplaySlot(response.displaySlot || 0);
          setRoom({ role: 'display', code: response.code });
          setRoomStatus(response.status);
          history.replaceState(null, '', location.pathname);
      setView('display');
          socket.emit('display:fullscreen', Boolean(document.fullscreenElement));
          socket.emit('display:clock', clockStatusRef.current.phase === 'synced' ? clockStatusRef.current.rtt : null);
        });
      }
    };
    const disconnected = () => { timeline.current.reset(); setStatus('Reconnecting'); };
    const failed = () => setStatus('Server unavailable');
    const statusUpdate = next => {
      if (roomRef.current?.code === next.code) setRoomStatus(next);
    };
    const ended = payload => {
      if (roomRef.current?.code !== payload.code) return;
      clearSession(roomRef.current.role === 'host' ? HOST_SESSION_KEY : DISPLAY_SESSION_KEY);
      setRoom(null);
      timeline.current.reset();
      setRoomStatus(null);
      setView('home');
      setError(payload.reason);
    };
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    socket.on('room:status', statusUpdate);
    const lightingUpdate = payload => {
      if (roomRef.current?.code !== payload.code) return;
      setRoomStatus(previous => previous?.code === payload.code ? { ...previous, lighting: payload.lighting } : previous);
    };
    socket.on('lighting:state', lightingUpdate);
    socket.on('room:ended', ended);
    return () => {
      clock.stop();
      socket.off('connect', connected);
      socket.off('disconnect', disconnected);
      socket.off('connect_error', failed);
      socket.off('room:status', statusUpdate);
      socket.off('lighting:state', lightingUpdate);
      socket.off('room:ended', ended);
      socket.close();
    };
  }, []);

  useEffect(() => { timeline.current.reset(); }, [room?.code]);
  useEffect(() => {
    const update = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  useEffect(() => {
    if (room?.role === 'display' && status === 'Server connected' && roomStatus?.code === room.code) {
      socketRef.current?.emit('display:fullscreen', fullscreen);
    }
  }, [fullscreen, room?.role, room?.code, roomStatus?.code, status]);
  useEffect(() => {
    const state = roomStatus?.lighting;
    if (!room || !state || roomStatus.code !== room.code) return;
    timeline.current.at(clockRef.current?.now() ?? null, displaySlot);
    timeline.current.receive(state);
  }, [roomStatus?.lighting, roomStatus?.code, room?.code, displaySlot]);
  useEffect(() => {
    if (view !== 'display') return;
    function key(e) {
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat &&
          !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        e.preventDefault(); outputRef.current?.open();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [view]);

  function sendLighting(patch, callback) {
    const socket = socketRef.current;
    if (!socket?.connected) { callback({ ok: false }); return; }
    socket.timeout(4000).emit('lighting:update', patch, (error, response) => callback(error ? { ok: false } : response));
  }

  const inviteLink = useMemo(() => {
    if (!room || room.role !== 'host') return '';
    const url = new URL(location.href);
    url.search = '';
    if (selectedAddress) url.hostname = selectedAddress;
    url.searchParams.set('room', room.code);
    return url.toString();
  }, [room, selectedAddress]);

  function createRoom() {
    setError('');
    const socket = socketRef.current;
    if (!socket?.connected) { setError('Wait for the server connection, then try again.'); return; }
    socket.emit('room:create', { name: 'Luma room' }, response => {
      if (!response?.ok) { setError(response?.error || 'Could not create a room.'); return; }
      const session = { code: response.code, token: response.token };
      saveSession(HOST_SESSION_KEY, session);
      setRoom({ role: 'host', code: response.code });
      setRoomCode(response.code);
      setRoomStatus(response.status);
      history.replaceState(null, '', location.pathname);
      setView('host');
      setError('');
    });
  }

  function joinRoom(event) {
    event?.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) {
      setError('Enter the six-character room code.');
      return;
    }
    const session = {
      code,
      clientId: readSession(DISPLAY_SESSION_KEY)?.clientId || makeClientId(),
      name: displayName.trim() || 'Display'
    };
    const socket = socketRef.current;
    if (!socket?.connected) { setError('Wait for the server connection, then try again.'); return; }
    socket.emit('room:join', session, response => {
      if (!response?.ok) { setError(response?.error || 'Could not join the room.'); return; }
      saveSession(DISPLAY_SESSION_KEY, session);
      setDisplaySlot(response.displaySlot || 0);
          setRoom({ role: 'display', code: response.code });
      setRoomStatus(response.status);
      history.replaceState(null, '', location.pathname);
      setView('display');
      socket.emit('display:clock', clockStatusRef.current.phase === 'synced' ? clockStatusRef.current.rtt : null);
      setError('');
    });
  }

  function endRoom() {
    const socket = socketRef.current;
    if (socket?.connected) socket.emit('room:end', {}, () => {});
    clearSession(HOST_SESSION_KEY);
    setRoom(null);
    setRoomStatus(null);
    setView('home');
  }

  function leaveRoom() {
    const socket = socketRef.current;
    if (socket?.connected) socket.emit('room:leave', {}, () => {});
    clearSession(DISPLAY_SESSION_KEY);
    setRoom(null);
    setRoomStatus(null);
    setView('home');
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      document.getElementById('invite-link')?.select();
      setError('Link selected. Copy it with Ctrl+C.');
    }
  }

  return (
    <main className="setup-shell">
      <div className="app-fluid" aria-hidden="true">
        {!outputOpen && <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <ChromaticFluid
            height="100%"
            style={{ position: 'relative', width: '100%', overflow: 'hidden', background: '#000' }}
          />
        </div>}
      </div>
      <header className="topbar">
        <nav className="reference-nav" aria-label="Workspace navigation">
          <span className="reference-nav-indicator" aria-hidden="true" data-room={view !== 'home'} />
          <button aria-current={view === 'home' ? 'page' : undefined} onClick={() => {
            if (room) setView('home');
            else navigateEntry('home');
          }}>PHASR</button>
          <button aria-current={view !== 'home' ? 'page' : undefined} onClick={() => {
            if (room) setView(room.role === 'host' ? 'host' : 'display');
            else navigateEntry('rooms');
          }}>Room</button>
        </nav>
        <span className={'connection ' + (status === 'Server connected' ? 'online' : '')}><i />{status}</span>
        <span className={'clock-status ' + clockStatus.phase} title={clockStatus.phase === 'synced'
          ? `Best recent RTT: ${Math.round(clockStatus.rtt)} ms. ${clockStatus.driftReady ? `Estimated clock drift: ${clockStatus.driftPpm} ppm.` : 'Learning clock drift.'} Screen timing also depends on the display.`
          : 'Waiting for clock samples'}>
          {clockStatus.phase === 'synced' ? `Clock locked · ${Math.round(clockStatus.rtt)} ms RTT` : clockStatus.phase === 'syncing' ? 'Clock syncing' : 'Clock offline'}
        </span>
      </header>

      <PageTransition pageKey={view}>
      {view === 'home' && <section className="welcome workspace-page hub-page" aria-label="PHASR">
        <div className="hub-grid">
          <article className="entry-card frost-card hub-card">
            <h2>What is PHASR?</h2>
            <div className="hub-card-copy">
              <p>PHASR turns connected screens into a coordinated lighting system. Use laptops, phones and other browser-equipped displays as light sources controlled from one console.</p>
              <p>Mix RGB channels, adjust brightness and switch between solid color, pulse, strobe and color cycle effects. Each display renders the effect locally, using a shared clock estimate to keep the screens aligned.</p>
              <p>Bring devices into a room with an invitation link or code. Timing depends on your network and screen hardware.</p>
            </div>
          </article>
          <article className="entry-card frost-card hub-card">
            <h2>How to use it</h2>
            <div className="hub-card-copy">
              <ol>
                <li><strong>Create a room.</strong> Open Room on the host device and start a session. You’ll get a room code and an invitation link.</li>
                <li><strong>Connect your displays.</strong> Open the link or enter the code on each device, then launch fullscreen output.</li>
                <li><strong>Run the lighting.</strong> Use the host console to set RGB values, brightness, effect mode and speed. Blackout stops the output when you need it dark.</li>
              </ol>
            </div>
            <button className="card-action" onClick={() => navigateEntry('rooms')}>Open room</button>
          </article>
        </div>
      </section>}
      {view === 'rooms' && <section className="welcome workspace-page hub-page" aria-label="Room">
        <div className="hub-grid">
          <article className="entry-card frost-card hub-card">
            <h2>Create a room</h2>
            <div className="hub-card-copy">
              <p>Choose this option on the device that will host the session. The host gets the lighting console and decides what every connected display shows.</p>
              <p>Once the room is created, copy the invitation link or share the room code with your displays. Keep the host page open while others connect.</p>
              <p>The room view shows connected devices, and the console lets you change colors and effects as the session runs.</p>
            </div>
            <button className="card-action" onClick={() => navigateEntry('create')}>Create room</button>
          </article>
          <article className="entry-card frost-card hub-card">
            <h2>Join a room</h2>
            <div className="hub-card-copy">
              <p>Use this option on a device you want to turn into a light. Enter the code provided by the host and give the display a name so it’s easy to identify.</p>
              <p>After joining, enter fullscreen output and leave the page open. The host controls the color, brightness and effect for the connected screens.</p>
              <p>If the room is unreachable, check that the host is online and its invitation link opens on this device.</p>
            </div>
            <button className="card-action" onClick={() => navigateEntry('join')}>Join room</button>
          </article>
        </div>
      </section>}
      {view === 'controls' && <section className="entry-page">
        <div className="entry-page-card frost-card">
          <h1>Lighting controls</h1>
          <p className="intro">Create a room to open the lighting console.</p>
          <button className="primary" onClick={() => navigateEntry('create')}>Create room ↗</button>
        </div>
      </section>}
      {view === 'create' && <CreateRoomPage connected={status === 'Server connected'} onCreate={createRoom}
        onBack={() => navigateEntry('rooms')} error={error} />}
      {view === 'join' && <JoinRoomPage code={roomCode} setCode={setRoomCode} name={displayName} setName={setDisplayName}
        connected={status === 'Server connected'} onJoin={joinRoom} onBack={() => navigateEntry('rooms')} error={error} />}
      {view === 'host' && room && <section className="room-page">

        <LightingDesk warning={roomStatus && !roomStatus.lighting ? "The lighting server is out of date. Restart the development server with npm run dev." : null} lighting={roomStatus?.lighting} send={sendLighting} roomCode={room.code}
          connected={status === 'Server connected' && Boolean(roomStatus?.hostConnected)}
          openOutput={() => outputRef.current?.open()} />
        <div className="room-layout">
          <section className="entry-card invite-card">
            <div className="connection-card-heading">
              <h2>Room invitation</h2>
            </div>
            <div className="room-code-block">
              <span className="connection-label">Room code</span><strong className="room-code">{room.code}</strong>
              <p className="card-copy">Share this code with your displays to connect them.</p>
            </div>
            <div className="invite-field">
              <label htmlFor="invite-link">Invitation link</label>
              <div className="invite-row">
                <input id="invite-link" value={inviteLink} readOnly />
                <button className="copy-button" onClick={copyInvite}>{copied ? 'Copied' : 'Copy link'}</button>
              </div>
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
            <div className="invite-card-footer">
              <label className="network-choice">Network address
                <select value={selectedAddress || location.hostname}
                  onChange={event => setSelectedAddress(event.target.value)}
                  disabled={!isLoopback || addresses.length < 2}>
                  {isLoopback && addresses.length ? addresses.map(address =>
                    <option key={address} value={address}>{address}</option>
                  ) : <option value={selectedAddress || location.hostname}>{selectedAddress || location.hostname}</option>}
                </select>
              </label>
              <EndRoomButton onConfirm={endRoom} />
            </div>
          </section>
          <ConnectedDisplaysCard roomStatus={roomStatus} />
        </div>
      </section>}

      {view === 'display' && room && <section className="room-entry-layout display-welcome">
        <div className="room-entry-card room-entry-main frost-card">
        <p className="eyebrow">Client display / Room {room.code}</p>
        <h1>Connected to the room.</h1>
        <p className="intro">This computer is ready to receive the host’s lighting session. Keep this page open.</p>
        {roomStatus && !roomStatus.lighting && <p className="error-message" role="alert">The host’s lighting server needs to be restarted.</p>}
        <div className="setup-status">
          <span className="host-status-divider" aria-hidden="true" />
          <div className="host-status-copy"><strong>{roomStatus?.hostConnected ? 'Host connected' : 'Host reconnecting'}</strong><small>{roomStatus?.displayCount ?? 0} other display(s) connected</small></div>
          <span className="host-status-divider" aria-hidden="true" />
        </div>
        <details className="display-calibration"><summary>Display calibration</summary>
          <label>Local brightness <output>{calibration}%</output>
            <input type="range" min="10" max="100" value={calibration} onChange={e => calibrate(Number(e.target.value))} />
          </label><p>Adjust this screen only to balance its brightness with the others.</p>
        </details>
        <div className="display-page-actions"><button className="secondary leave-button" onClick={leaveRoom}>Leave room</button>
        <button className="primary leave-button" onClick={() => outputRef.current?.open()}>Enter fullscreen output <kbd>F</kbd></button></div>
        {error && <p className="error-message" role="alert">{error}</p>}
        </div>
        <aside className="room-entry-card room-entry-guide"><h2>Display output</h2><p>Enter fullscreen to use this screen as a light. Keep the page open while the host runs the session.</p></aside>
      </section>}

      </PageTransition>

      <LightOutput displaySlot={room?.role === 'display' ? displaySlot : 0} calibration={calibration} onOpenChange={setOutputOpen} ref={outputRef} timeline={timeline} clock={clockRef} lighting={roomStatus?.lighting}
        serverReady={Boolean(roomStatus?.lighting)} localDisplay={room?.role === 'display'} connected={status === 'Server connected' && Boolean(room && roomStatus?.hostConnected)} />
    </main>
  );
}
