import { useEffect, useRef } from 'react';
import phasrLogo from '../assets/phasr-navbar.svg';

function DeviceRow({ display, host = false }) {
  const status = host ? 'Connected' : !display.online ? 'Reconnecting'
    : display.clockRtt == null ? 'Clock syncing' : String(display.clockRtt) + ' ms RTT';

  return <div className={host ? "device-row host-device-row" : "device-row"}>
    <span className={'device-icon' + (host ? '' : ' display-icon')} aria-hidden="true">{host ? <img src={phasrLogo} alt="" /> : 'D'}</span>
    <span className="device-info">
      <strong>{host ? 'This computer' : display.name}</strong>
      <small>{host ? 'Host controller' : display.fullscreen ? 'Fullscreen output' : 'Client display'}</small>
    </span>
    <span className={'device-state' + (!host && !display.online ? ' offline' : '')}>{status}</span>
  </div>;
}

export function ConnectedDisplaysCard({ roomStatus }) {
  const cardRef = useRef(null);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const displays = roomStatus?.displays || [];

  function positionDialog() {
    const card = cardRef.current;
    const dialog = dialogRef.current;
    if (!card || !dialog?.open) return;
    const anchor = card.getBoundingClientRect();
    const panel = dialog.getBoundingClientRect();
    const left = Math.max(12, Math.min(anchor.right - panel.width, window.innerWidth - panel.width - 12));
    const top = Math.max(12, Math.min(anchor.top - panel.height - 12, window.innerHeight - panel.height - 12));
    dialog.style.left = left + 'px';
    dialog.style.top = top + 'px';
  }

  function openList() {
    dialogRef.current?.showModal();
    positionDialog();
  }

  useEffect(() => {
    window.addEventListener('resize', positionDialog);
    return () => window.removeEventListener('resize', positionDialog);
  }, []);

  function dismissBackdrop(event) {
    if (event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) {
      event.currentTarget.close();
    }
  }

  return <section className="entry-card display-list" ref={cardRef}>
    <div className="connection-card-heading">
      <h2>Connected displays</h2>
      <span className="room-live">{roomStatus?.displayCount ?? 0} online</span>
    </div>
    <div className="connection-devices">
      <DeviceRow host />
      {displays.slice(0, 3).map((display, index) => <DeviceRow key={display.name + index} display={display} />)}
    </div>
    <div className="display-list-actions">
      {!displays.length && <div className="empty-devices">
        <strong>Waiting for a display</strong>
        <small>Connected displays will appear here.</small>
      </div>}
      <button ref={triggerRef} className="display-list-trigger" onClick={openList}>See all</button>
    </div>
    <div className="connection-timing">
      <p>Scheduled updates use {roomStatus?.leadMs ?? 180} ms of lead time. RTT measures the network path.</p>
    </div>
    <dialog ref={dialogRef} className="display-list-dialog" aria-labelledby="display-list-title"
      onClick={dismissBackdrop} onClose={() => triggerRef.current?.focus({ preventScroll: true })}>
      <div className="display-dialog-heading">
        <div><h2 id="display-list-title">All displays</h2><span>{roomStatus?.displayCount ?? 0} online</span></div>
        <button className="display-dialog-close" onClick={() => dialogRef.current?.close()}>Close</button>
      </div>
      <div className="display-dialog-scroll">
        <DeviceRow host />
        {displays.map((display, index) => <DeviceRow key={display.name + index} display={display} />)}
        {!displays.length && <p className="dialog-empty">No client displays have joined yet.</p>}
      </div>
    </dialog>
  </section>;
}