export function RoomEntryLayout({ onBack, children, guideTitle, guide }) {
  return <section className="room-entry-layout">
    <div className="room-entry-card room-entry-main frost-card">
      <button className="room-back" type="button" onClick={onBack}><svg className="room-back-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5m7-7-7 7 7 7" /></svg>Room</button>
      {children}
    </div>
    <aside className="room-entry-card room-entry-guide" aria-label={guideTitle}>
      <h2>{guideTitle}</h2>
      {guide}
    </aside>
  </section>;
}