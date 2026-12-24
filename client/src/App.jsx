import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const HOST_SESSION_KEY = 'luma.host-session.v1';
const DISPLAY_SESSION_KEY = 'luma.display-session.v1';
const readSession = key => {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; }
};
const saveSession = (key, value) => sessionStorage.setItem(key, JSON.stringify(value));
const clearSession = key => sessionStorage.removeItem(key);
const makeClientId = () => globalThis.crypto?.randomUUID?.() ||
  'display-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const initialCode = new URLSearchParams(location.search).get('room') || '';
const initialHost = readSession(HOST_SESSION_KEY);
const initialDisplay = readSession(DISPLAY_SESSION_KEY);
const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export default function App() {
  const [status, setStatus] = useState('Connecting');
  const [view, setView] = useState(initialCode ? 'join' : initialHost ? 'host' : initialDisplay ? 'display' : 'home');
  const [roomCode, setRoomCode] = useState(initialCode || initialHost?.code || initialDisplay?.code || '');
  const [room, setRoom] = useState(initialHost ? { role: 'host', code: initialHost.code } :
    initialDisplay ? { role: 'display', code: initialDisplay.code } : null);
  const [roomStatus, setRoomStatus] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState('');
  const [displayName, setDisplayName] = useState('Display');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const socketRef = useRef(null);
  const roomRef = useRef(room);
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
          setRoom({ role: 'display', code: response.code });
          setRoomStatus(response.status);
          setView('display');
        });
      }
    };
    const disconnected = () => setStatus('Reconnecting');
    const failed = () => setStatus('Server unavailable');
    const statusUpdate = next => {
      if (roomRef.current?.code === next.code) setRoomStatus(next);
    };
    const ended = payload => {
      if (roomRef.current?.code !== payload.code) return;
      clearSession(roomRef.current.role === 'host' ? HOST_SESSION_KEY : DISPLAY_SESSION_KEY);
      setRoom(null);
      setRoomStatus(null);
      setView('home');
      setError(payload.reason);
    };
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    socket.on('room:status', statusUpdate);
    socket.on('room:ended', ended);
    return () => {
      socket.off('connect', connected);
      socket.off('disconnect', disconnected);
      socket.off('connect_error', failed);
      socket.off('room:status', statusUpdate);
      socket.off('room:ended', ended);
      socket.close();
    };
  }, []);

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
      setRoom({ role: 'display', code: response.code });
      setRoomStatus(response.status);
      setView('display');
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
      <header className="topbar">
        <a className="brand" href="/" aria-label="Luma home" onClick={event => { event.preventDefault(); if (!room) setView('home'); }}>
          <span className="brand-mark" aria-hidden="true">L</span><span>Luma</span>
        </a>
        <span className="top-label">Synchronized screen lighting</span>
        <span className={'connection ' + (status === 'Server connected' ? 'online' : '')}><i />{status}</span>
      </header>

      {view === 'home' && <section className="welcome">
        <p className="eyebrow">LOCAL LIGHTING SESSION</p>
        <h1>Bring your<br />screens together.</h1>
        <p className="intro">Start a room on this computer, then send the join code to every screen you want to connect.</p>
        <div className="entry-grid">
          <article className="entry-card host-card">
            <p className="eyebrow">HOST COMPUTER</p>
            <h2>Create a room</h2>
            <p>Keep this dashboard open to invite screens and manage the room.</p>
            <button className="primary" onClick={createRoom} disabled={status !== 'Server connected'}>Create room <span aria-hidden="true">↗</span></button>
          </article>
          <form className="entry-card" onSubmit={event => { event.preventDefault(); setView('join'); setError(''); }}>
            <p className="eyebrow">CLIENT DISPLAY</p>
            <h2>Join a room</h2>
            <p>Enter the six-character code shared by the host.</p>
            <label className="field-label" htmlFor="room-code">Room code</label>
            <input id="room-code" className="code-input" value={roomCode} maxLength={6} placeholder="ABC123" onChange={event => setRoomCode(event.target.value.toUpperCase())} />
            <button className="secondary" type="submit">Continue</button>
          </form>
        </div>
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>}

      {view === 'join' && <section className="welcome narrow">
        <button className="back-button" onClick={() => { setView('home'); setError(''); }}>← Back</button>
        <p className="eyebrow">JOIN CLIENT DISPLAY</p>
        <h1>Connect to<br />the host.</h1>
        <p className="intro">Enter a room code to connect this computer as a display.</p>
        <form className="join-form" onSubmit={joinRoom}>
          <label className="field-label" htmlFor="join-code">Room code</label>
          <input id="join-code" className="code-input" value={roomCode} maxLength={6} autoComplete="off" placeholder="ABC123" onChange={event => setRoomCode(event.target.value.toUpperCase())} />
          <label className="field-label" htmlFor="display-name">Display name <span>optional</span></label>
          <input id="display-name" value={displayName} maxLength={24} onChange={event => setDisplayName(event.target.value)} />
          <button className="primary" type="submit" disabled={status !== 'Server connected'}>Join room <span aria-hidden="true">→</span></button>
        </form>
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>}

      {view === 'host' && room && <section className="room-page">
        <div className="room-heading">
          <div><p className="eyebrow">MASTER CONTROLLER / ROOM OPEN</p><h1>Your room is ready.</h1><p className="intro">Share the link or code with each computer that will become a display.</p></div>
          <button className="danger-button" onClick={endRoom}>End room</button>
        </div>
        <div className="room-layout">
          <section className="entry-card invite-card">
            <p className="eyebrow">INVITATION</p>
            <span className="room-code">{room.code}</span>
            <p className="card-copy">Enter this code on each computer, or share the direct link.</p>
            <div className="invite-row"><input id="invite-link" value={inviteLink} readOnly aria-label="Room invitation link" /><button className="secondary copy-button" onClick={copyInvite}>{copied ? 'Copied' : 'Copy link'}</button></div>
            {isLoopback && addresses.length > 1 && <label className="network-choice">Network address
              <select value={selectedAddress} onChange={event => setSelectedAddress(event.target.value)}>
                {addresses.map(address => <option key={address} value={address}>{address}</option>)}
              </select>
            </label>}
            {!addresses.length && <p className="inline-note">The invitation uses this computer’s current address. If clients cannot open it, use this computer’s LAN IPv4 address and port 5173.</p>}
          </section>
          <section className="entry-card display-list">
            <div className="list-heading"><div><p className="eyebrow">CONNECTED DISPLAYS</p><h2>{roomStatus?.displayCount ?? 0}<span> online</span></h2></div><span className="room-live"><i /> ROOM LIVE</span></div>
            <div className="device-row host-device"><span className="device-icon">H</span><span><strong>This computer</strong><small>Master controller</small></span><span className="device-state">Connected</span></div>
            {roomStatus?.displays.map((display, index) => <div className="device-row" key={display.name + index}>
              <span className="device-icon display-icon">D</span><span><strong>{display.name}</strong><small>Client display</small></span>
              <span className={'device-state ' + (display.online ? '' : 'offline')}>{display.online ? 'Connected' : 'Reconnecting'}</span>
            </div>)}
            {!roomStatus?.displays.length && <div className="empty-devices"><span>Waiting for the first display</span><small>Leave this room open while others connect.</small></div>}
          </section>
        </div>
      </section>}

      {view === 'display' && room && <section className="welcome narrow display-welcome">
        <p className="eyebrow">CLIENT DISPLAY / ROOM {room.code}</p>
        <h1>Connected<br />to the room.</h1>
        <p className="intro">This computer is ready to receive the host’s lighting session. Keep this page open.</p>
        <div className="setup-status"><span className="status-dot" /><span><strong>{roomStatus?.hostConnected ? 'Host connected' : 'Host reconnecting'}</strong><small>{roomStatus?.displayCount ?? 0} other display(s) connected</small></span></div>
        <button className="secondary leave-button" onClick={leaveRoom}>Leave room</button>
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>}

      <footer><span>SELF-HOSTED · LOCAL NETWORK</span><span>NO CLOUD REQUIRED</span></footer>
    </main>
  );
}
