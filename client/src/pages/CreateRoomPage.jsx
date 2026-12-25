import { RoomEntryLayout } from './RoomEntryLayout.jsx';

export function CreateRoomPage({ connected, onCreate, onBack, error }) {
  return <RoomEntryLayout onBack={onBack} guideTitle="Hosting a session" guide={<>
    <p>This device becomes the lighting controller. After creating the room, share its code or invitation link with your displays.</p>
    <p>Keep the host page open while the session runs. The console shows connected displays and lets you adjust their lighting.</p>
  </>}>
    <h1>Create a room</h1>
    <p className="room-entry-intro">Start a lighting session and invite displays to join.</p>
    <div className="create-room-controller">
      <span className="controller-divider" aria-hidden="true" />
      <div className="room-entry-detail"><span>Controller</span><strong>This device</strong></div>
      <span className="controller-divider" aria-hidden="true" />
    </div>
    <button className="card-action" onClick={onCreate} disabled={!connected}>Create room</button>
    {!connected && <p className="room-entry-note">Connect to the server to create a room.</p>}
    {error && <p className="error-message" role="alert">{error}</p>}
  </RoomEntryLayout>;
}