import { useEffect, useRef, useState } from 'react';
import { MODES, initialLighting } from '../lighting.mjs';

const labels = { solid: 'Solid', pulse: 'Pulse', strobe: 'Strobe', cycle: 'Color cycle' };
const channels = ['Red', 'Green', 'Blue'];
const colors = ['#ee777f', '#73cb9a', '#829dff'];
const presets = [[80,110,255], [255,55,110], [255,150,45], [30,225,155]];
const names = ['Ice blue', 'Rose', 'Amber', 'Mint'];
const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const paths = {
  solid: 'M3 12H25',
  pulse: 'M2 15C6 15 6 5 11 5S16 19 21 19C24 19 25 15 26 12',
  strobe: 'M2 19H7V5H13V19H19V5H25V19H27',
  cycle: 'M5 12a9 9 0 0 1 16-6l3 3M24 4v5h-5M23 13a9 9 0 0 1-16 6l-3-3M4 21v-5h5'
};
function ArrowKeyIcon({ direction }) {
  return <svg className="arrow-key-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={direction === 'up' ? 'M12 19V5m-6 6 6-6 6 6' : 'M12 5v14m-6-6 6 6 6-6'} />
  </svg>;
}
function ModeIcon({ mode }) {
  return <svg viewBox="0 0 28 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[mode]} /></svg>;
}

function RangeSlider({ label, value, min, max, step, update, color, onFocus }) {
  const touch = useRef(null);
  const suppressNative = useRef(false);
  const releaseTimer = useRef(null);
  useEffect(() => () => clearTimeout(releaseTimer.current), []);
  function setFromPointer(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const next = Math.min(max, Math.max(min, min + Math.round(fraction * (max - min) / step) * step));
    update(Number(next.toFixed(4)));
  }
  function down(event) {
    if (event.pointerType !== 'touch') return;
    clearTimeout(releaseTimer.current);
    suppressNative.current = true;
    touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    onFocus();
  }
  function move(event) {
    const gesture = touch.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
    if (!gesture.dragging && dy > 8 && dy > dx) { touch.current = null; return; }
    if (dx > 8 && dx > dy) gesture.dragging = true;
    if (gesture.dragging) setFromPointer(event);
  }
  function finish(event, cancelled) {
    const gesture = touch.current;
    if (gesture && gesture.id === event.pointerId && !cancelled) {
      const dy = Math.abs(event.clientY - gesture.y);
      if (gesture.dragging || dy <= 8) setFromPointer(event);
    }
    touch.current = null;
    releaseTimer.current = setTimeout(() => { suppressNative.current = false; }, 500);
  }
  return <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
    onFocus={onFocus} onPointerDown={down} onPointerMove={move}
    onPointerUp={event => finish(event, false)} onPointerCancel={event => finish(event, true)}
    onClick={event => { if (suppressNative.current) event.preventDefault(); }}
    onChange={event => { if (!suppressNative.current) update(Number(event.target.value)); }}
    style={{ '--track-color': color || '#c0aeea', '--progress': ((value - min) / (max - min) * 100) + '%' }} />;
}
export function LightingDesk({ lighting, send, connected, openOutput, roomCode, warning }) {
  const [draft, setDraft] = useState(lighting || initialLighting());
  const [selected, setSelected] = useState('Red');
  const current = useRef(draft);
  const pending = useRef(0);
  const sequence = useRef(0);
  const set = value => { current.current = value; setDraft(value); };
  useEffect(() => {
    if (lighting && !pending.current) { current.current = lighting; setDraft(lighting); }
  }, [lighting]);
  function change(patch) {
    if (!connected) return;
    const id = ++sequence.current;
    pending.current++;
    set({ ...current.current, ...patch });
    send(patch, response => {
      pending.current--;
      if (id === sequence.current && response?.ok) set(response.lighting);
      else if (id === sequence.current && !response?.ok) set(lighting || initialLighting());
    });
  }
  function mode(value) {
    change({ mode: value, blackout: false });
  }
  function stop() { change({ blackout: true }); }
  function nudge(direction, large) {
    const s = current.current;
    if (selected === 'Brightness') change({ brightness: Math.max(0, Math.min(100, s.brightness + direction * (large ? 10 : 3))) });
    else if (selected === 'Duty') change({ duty: Math.max(10, Math.min(50, s.duty + direction * (large ? 10 : 2))) });
    else if (selected === 'Strobe limit') change({ maxStrobeHz: Math.max(.5, Math.min(3, s.maxStrobeHz + direction * (large ? .5 : .1))) });
    else if (selected === 'Speed') change({ rate: Math.round(Math.max(.25, Math.min(3, s.rate + direction * (large ? .5 : .15))) * 100) / 100 });
    else {
      const rgb = [...s.rgb], i = channels.indexOf(selected);
      rgb[i] = Math.max(0, Math.min(255, rgb[i] + direction * (large ? 25 : 5)));
      change({ rgb });
    }
  }
  useEffect(() => {
    function key(e) {
      const editing = ['TEXTAREA', 'SELECT'].includes(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.type !== 'range');
      if (e.code === 'Space' && !editing) {
        e.preventDefault(); stop(); return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || editing) return;
      const select = { KeyR: 'Red', KeyG: 'Green', KeyB: 'Blue', KeyI: 'Brightness', KeyS: 'Speed' }[e.code];
      if (select) { e.preventDefault(); setSelected(select); }
      else if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        mode(MODES[(MODES.indexOf(current.current.mode) + 1) % MODES.length]);
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault(); nudge(e.code === 'ArrowUp' ? 1 : -1, e.shiftKey);
      } else if (e.code === 'KeyF' && !e.repeat) { e.preventDefault(); openOutput(); }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const setChannel = (i, value) => { const rgb = [...current.current.rgb]; rgb[i] = Number(value); change({ rgb }); };
  const slider = (label, value, min, max, step, update, suffix, color) => <label className={'desk-slider ' + (selected === label ? 'selected' : '')} key={label}>
    <span><b>{label}</b><output>{suffix}</output></span>
    <RangeSlider label={label} value={value} min={min} max={max} step={step} update={update} color={color} onFocus={() => setSelected(label)} />
  </label>;
  const preview = 'rgb(' + draft.rgb.map(v => Math.round(v * draft.brightness / 100)).join(',') + ')';
  return <section className="desk">
    <div className="desk-grid">
      <div className="desk-main desk-panel desk-primary">
    <div className="desk-heading"><div><p className="desk-session">Session <strong>{roomCode}</strong></p><h1>Lighting desk</h1></div>
      <div className="desk-actions"><button className="secondary" onClick={openOutput}>Fullscreen output <kbd>F</kbd></button>
        <button className="secondary" onClick={() => change(draft.paused ? { paused: false } : { paused: true, blackout: false })} disabled={draft.blackout}>
          {draft.paused ? 'Resume session' : 'Pause session'}</button>
        <button className="stop-button" onClick={stop}>Blackout <kbd>Space</kbd></button></div></div>

        {warning && <p className="error-message" role="alert">{warning}</p>}
      <div className="preview-panel" style={{ '--preview': preview }}>
          <div className="preview-art" aria-hidden="true" />
          <div className="preview-top"><span>Output preview</span><span>{draft.blackout ? 'BLACKOUT' : draft.paused ? 'PAUSED' : labels[draft.mode]}</span></div>
          <div className="preview-bottom"><strong>{hex(draft.rgb)}</strong><span>RGB {draft.rgb.join(' / ')}</span></div>
        </div>
        <section className="desk-group"><div className="panel-title"><h2>Effect mode</h2><span>M to cycle</span></div>
          <div className="mode-grid">{MODES.map(m => <button key={m} aria-pressed={draft.mode === m} className={draft.mode === m ? 'mode-button active' : 'mode-button'} onClick={() => mode(m)}><ModeIcon mode={m} />{labels[m]}</button>)}</div>
          {draft.blackout && <button className="secondary resume" onClick={() => change({ blackout: false, mode: 'solid' })}>Resume solid output</button>}
        </section>
        <section className="desk-group"><div className="panel-title"><h2>Color presets</h2></div>
          <div className="preset-grid">{presets.map((rgb, i) => <button key={names[i]} onClick={() => change({ rgb, blackout: false })}><i style={{ background: hex(rgb) }} />{names[i]}</button>)}</div>
        </section>
      </div>
      <section className="desk-panel controls-panel tone-dark" aria-label="Light controls">
        <div className="panel-title"><h2>Light controls</h2></div>
        <div className="slider-group">
          <h3 className="control-caption">Colour mix</h3>
          {channels.map((c, i) => slider(c, draft.rgb[i], 0, 255, 1, v => setChannel(i, v), draft.rgb[i], colors[i]))}
        </div>
        <div className="slider-group">
          <h3 className="control-caption">Intensity &amp; timing</h3>
          {slider('Brightness', draft.brightness, 0, 100, 1, v => change({ brightness: v }), Math.round(draft.brightness) + '%')}
          {slider('Speed', draft.rate, .25, 3, .05, v => change({ rate: v }), Number(draft.rate).toFixed(2) + ' Hz')}
          {slider('Duty', draft.duty, 10, 50, 1, v => change({ duty: v }), Math.round(draft.duty) + '%')}
          {slider('Strobe limit', draft.maxStrobeHz ?? 2, .5, 3, .1, v => change({ maxStrobeHz: v }), (draft.maxStrobeHz ?? 2).toFixed(1) + ' Hz')}
        </div>
        <details className="key-guide"><summary><svg className="key-disclosure-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>Keyboard controls <span>Selected: {selected}</span></summary><p><kbd>R</kbd> <kbd>G</kbd> <kbd>B</kbd> select color · <kbd>I</kbd> brightness · <kbd>S</kbd> speed</p><p><kbd aria-label="Up arrow"><ArrowKeyIcon direction="up" /></kbd> <kbd aria-label="Down arrow"><ArrowKeyIcon direction="down" /></kbd> adjust · <kbd>Shift</kbd> larger steps</p><p><kbd>M</kbd> mode · <kbd>F</kbd> fullscreen · <kbd>Space</kbd> blackout</p></details>
      </section>
    </div>
  </section>;
}

