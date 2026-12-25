import { useRef } from 'react';

export function EndRoomButton({ onConfirm }) {
  const dialog = useRef(null);
  const trigger = useRef(null);
  return <>
    <button ref={trigger} className="end-room-button" onClick={() => dialog.current?.showModal()}>End room</button>
    <dialog ref={dialog} className="end-room-dialog" aria-labelledby="end-room-title" aria-describedby="end-room-description"
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <h2 id="end-room-title">End this room?</h2>
      <p id="end-room-description">All connected displays will be disconnected and this room code will stop working.</p>
      <div className="end-room-dialog-actions">
        <button autoFocus onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="confirm-end-room" onClick={() => { dialog.current?.close(); onConfirm(); }}>End room</button>
      </div>
    </dialog>
  </>;
}