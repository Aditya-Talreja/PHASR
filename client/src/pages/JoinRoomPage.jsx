import { RoomEntryLayout } from './RoomEntryLayout.jsx';

export function JoinRoomPage({ code, setCode, name, setName, connected, onJoin, onBack, error }) {
  return <RoomEntryLayout onBack={onBack} guideTitle="Joining a session" guide={<>
    <p>Ask the host for the room code or open their invitation link on this device.</p>
    <p>After joining, enter fullscreen output and keep this page open. The host controls the lighting for the room.</p>
    <p className="join-help">If the room is unreachable, check that the host is online and its invitation link opens on this device.</p>
  </>}>
    <h1>Join a room</h1>
    <p className="room-entry-intro">Enter the host’s room code to use this device as a lighting display.</p>
    <form className="join-form" onSubmit={onJoin}>
      <label className="field-label" htmlFor="join-code">Room code</label>
      <input id="join-code" className="code-input" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC123" onChange={e => setCode(e.target.value.toUpperCase())} />
      <label className="field-label" htmlFor="display-name">Display name <span>optional</span></label>
      <input id="display-name" value={name} maxLength={24} onChange={e => setName(e.target.value)} />
      <button className="card-action" type="submit" disabled={!connected}>Join room</button>
    </form>
    {error && <p className="error-message" role="alert">{error}</p>}
  </RoomEntryLayout>;
}