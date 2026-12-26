import { useEffect, useRef, useState } from 'react';
import { MODES, initialLighting } from '../lighting.mjs';

const labels = { solid: 'Solid', pulse: 'Pulse', strobe: 'Strobe', cycle: 'Color cycle', fade: 'Fade', gradient: 'Gradient', flicker: 'Soft flicker', sweep: 'Sweep' };
const channels = ['Red', 'Green', 'Blue'];
const colors = ['#ee777f', '#73cb9a', '#829dff'];
function hsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
  const channels = [[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h / 60) % 6];
  return channels.map(n => Math.round((n + m) * 255));
}
function rgbToHsv(rgb) {
  const [r, g, b] = rgb.map(n => n / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let h = !delta ? 0 : max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: (h * 60 + 360) % 360, s: max ? delta / max : 0, v: max };
}
function hexToRgb(value) {
  return [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
}
function ColourWheel({ rgb, onChange }) {
  const wheelRef = useRef(null);
  const markerRef = useRef(null);
  const selection = useRef(rgbToHsv(rgb));
  const changeRef = useRef(onChange);
  const gesture = useRef(null);
  const frame = useRef(0);
  const timer = useRef(0);
  const lastSent = useRef('');
  const lastSendTime = useRef(0);
  changeRef.current = onChange;

  function paint(h, s) {
    const angle = h * Math.PI / 180;
    if (markerRef.current) {
      markerRef.current.style.left = (50 + Math.cos(angle) * s * 46) + '%';
      markerRef.current.style.top = (50 + Math.sin(angle) * s * 46) + '%';
    }
  }
  useEffect(() => {
    if (!gesture.current) {
      selection.current = rgbToHsv(rgb);
      paint(selection.current.h, selection.current.s);
    }
  }, [rgb]);
  useEffect(() => {
    const wheel = wheelRef.current;
    const preventScroll = event => { if (event.cancelable) event.preventDefault(); };
    wheel.addEventListener('touchstart', preventScroll, { passive: false });
    wheel.addEventListener('touchmove', preventScroll, { passive: false });
    return () => {
      wheel.removeEventListener('touchstart', preventScroll);
      wheel.removeEventListener('touchmove', preventScroll);
      cancelAnimationFrame(frame.current);
      clearTimeout(timer.current);
    };
  }, []);
  function sendSelection() {
    const { h, s, v } = selection.current;
    const next = hsvToRgb(h, s, v || 1);
    const key = next.join(',');
    if (key === lastSent.current) return;
    lastSent.current = key;
    lastSendTime.current = performance.now();
    changeRef.current(next);
  }
  function scheduleSend() {
    const remaining = 50 - (performance.now() - lastSendTime.current);
    if (remaining <= 0) { clearTimeout(timer.current); timer.current = 0; sendSelection(); }
    else if (!timer.current) timer.current = setTimeout(() => { timer.current = 0; sendSelection(); }, remaining);
  }
  function renderPointer() {
    frame.current = 0;
    const active = gesture.current;
    if (!active) return;
    const { rect, x, y } = active;
    const dx = (x - rect.left - rect.width / 2) / (rect.width * .46);
    const dy = (y - rect.top - rect.height / 2) / (rect.height * .46);
    const h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    const s = Math.min(1, Math.hypot(dx, dy));
    selection.current = { h, s, v: active.value };
    paint(h, s);
    scheduleSend();
  }
  function down(event) {
    if (gesture.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    gesture.current = { id: event.pointerId, rect, x: event.clientX, y: event.clientY, value: selection.current.v || 1 };
    lastSent.current = '';
    event.currentTarget.setPointerCapture(event.pointerId);
    renderPointer();
  }
  function move(event) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    active.x = event.clientX; active.y = event.clientY;
    if (!frame.current) frame.current = requestAnimationFrame(renderPointer);
  }
  function finish(event, cancelled = false) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    cancelAnimationFrame(frame.current); frame.current = 0;
    clearTimeout(timer.current); timer.current = 0;
    if (!cancelled) {
      active.x = event.clientX; active.y = event.clientY;
      renderPointer();
      clearTimeout(timer.current); timer.current = 0;
      sendSelection();
    }
    gesture.current = null;
  }
  function key(event) {
    const delta = event.shiftKey ? .1 : .02;
    let { h, s, v } = selection.current;
    if (event.key === 'ArrowLeft') h = (h - 5 + 360) % 360;
    else if (event.key === 'ArrowRight') h = (h + 5) % 360;
    else if (event.key === 'ArrowUp') s = Math.min(1, s + delta);
    else if (event.key === 'ArrowDown') s = Math.max(0, s - delta);
    else return;
    event.preventDefault(); event.stopPropagation();
    selection.current = { h, s, v: v || 1 };
    paint(h, s);
    changeRef.current(hsvToRgb(h, s, v || 1));
  }
  return <div ref={wheelRef} className="colour-wheel" role="slider" tabIndex={0} aria-label="Colour wheel"
    aria-valuemin={0} aria-valuemax={359} aria-valuenow={Math.round(rgbToHsv(rgb).h) % 360}
    aria-valuetext={'Hue ' + Math.round(rgbToHsv(rgb).h) + ' degrees, saturation ' + Math.round(rgbToHsv(rgb).s * 100) + ' percent'}
    onKeyDown={key} onPointerDown={down} onPointerMove={move}
    onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)}>
    <span ref={markerRef} className="colour-wheel-marker" />
  </div>;
}
const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
const paths = {
  solid: 'M3 12H25',
  pulse: 'M2 15C6 15 6 5 11 5S16 19 21 19C24 19 25 15 26 12',
  strobe: 'M2 19H7V5H13V19H19V5H25V19H27',
  fade: 'M2 18L26 6M2 12L14 6M14 18L26 12',
  gradient: 'M3 5v14M9 5v14M15 5v14M21 5v14M27 5v14',
  flicker: 'M2 15L7 10 11 14 16 7 21 12 26 9',
  sweep: 'M3 12H25m-7-7 7 7-7 7',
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
  const [modeError, setModeError] = useState('');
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
      if (id !== sequence.current) return;
      if (response?.ok) {
        if (patch.mode && response.lighting?.mode !== patch.mode) {
          setModeError('This server does not support that mode yet. Restart or redeploy the PHASR server.');
        }
        set(response.lighting);
      } else {
        if (patch.mode) setModeError(response?.error || 'Could not change the effect mode. Check the room connection.');
        set(lighting || initialLighting());
      }
    });
  }
  function mode(value) {
    setModeError(connected ? '' : 'Reconnect to the room to change modes.');
    if (connected) change({ mode: value, blackout: false, paused: false });
  }
  function stop() { change({ blackout: true }); }
  function nudge(direction, large) {
    const s = current.current;
    if (selected === 'Brightness') change({ brightness: Math.max(0, Math.min(100, s.brightness + direction * (large ? 10 : 3))) });
    else if (selected === 'Duty') change({ duty: Math.max(10, Math.min(50, s.duty + direction * (large ? 10 : 2))) });
    else if (selected === 'Strobe limit') change({ maxStrobeHz: Math.max(.5, Math.min(4, s.maxStrobeHz + direction * (large ? .5 : .1))) });
    else if (selected === 'Transition time') change({ transitionMs: Math.max(0, Math.min(1000, (s.transitionMs ?? 250) + direction * (large ? 100 : 25))) });
    else if (selected === 'Minimum brightness') change({ minBrightness: Math.max(0, Math.min(100, (s.minBrightness ?? 0) + direction * (large ? 10 : 2))) });
    else if (selected === 'Speed') change({ rate: Math.round(Math.max(.25, Math.min(4, s.rate + direction * (large ? .5 : .15))) * 100) / 100 });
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
          <div className="mode-grid">{MODES.map(m => <button key={m} aria-pressed={draft.mode === m} className={draft.mode === m ? 'mode-button active' : 'mode-button'} onClick={() => mode(m)}><ModeIcon mode={m} /><span className="mode-label">{labels[m]}</span></button>)}</div>
          {modeError && <p className="error-message" role="alert">{modeError}</p>}
          {draft.blackout && <button className="secondary resume" onClick={() => change({ blackout: false, mode: 'solid' })}>Resume solid output</button>}
        </section>
        <section className="desk-group colour-palette-section">
          <div className="panel-title"><h2>Colour wheel</h2></div>
          <ColourWheel rgb={draft.rgb} onChange={rgb => change({ rgb, blackout: false })} />
          <label className="custom-colour">Custom colour
            <input type="color" value={hex(draft.rgb)} onChange={e => change({ rgb: hexToRgb(e.target.value), blackout: false })} />
            <span>{hex(draft.rgb)}</span>
          </label>
        </section>
        {['fade', 'gradient', 'sweep'].includes(draft.mode) && <section className="desk-group">
          <div className="panel-title"><h2>Accent colour</h2></div>
          <label className="custom-colour">Accent
            <input type="color" value={hex(draft.accent || [255, 100, 45])}
              onChange={e => change({ accent: hexToRgb(e.target.value), blackout: false })} />
            <span>{hex(draft.accent || [255, 100, 45])}</span>
          </label>
        </section>}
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
          {slider('Speed', draft.rate, .25, 4, .05, v => change({ rate: v }), Number(draft.rate).toFixed(2) + ' Hz')}
          {slider('Minimum brightness', draft.minBrightness ?? 0, 0, 100, 1, v => change({ minBrightness: v }), Math.round(draft.minBrightness ?? 0) + '%')}
            {slider('Duty', draft.duty, 10, 50, 1, v => change({ duty: v }), Math.round(draft.duty) + '%')}
            {slider('Strobe limit', draft.maxStrobeHz ?? 2, .5, 4, .1, v => change({ maxStrobeHz: v }), (draft.maxStrobeHz ?? 2).toFixed(1) + ' Hz')}
        </div>
        <div className="slider-group">
          <h3 className="control-caption">Transitions</h3>
          {slider('Transition time', draft.transitionMs ?? 250, 0, 1000, 25, v => change({ transitionMs: v }), (draft.transitionMs ?? 250) + ' ms')}
          <label className="curve-control">Fade curve
            <select value={draft.curve ?? 'smooth'} onChange={e => change({ curve: e.target.value })}>
              <option value="linear">Linear</option><option value="smooth">Smooth</option><option value="ease">Ease in / out</option>
            </select>
          </label>
        </div>
        <details className="key-guide"><summary><svg className="key-disclosure-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>Keyboard controls <span>Selected: {selected}</span></summary><p><kbd>R</kbd> <kbd>G</kbd> <kbd>B</kbd> select color · <kbd>I</kbd> brightness · <kbd>S</kbd> speed</p><p><kbd aria-label="Up arrow"><ArrowKeyIcon direction="up" /></kbd> <kbd aria-label="Down arrow"><ArrowKeyIcon direction="down" /></kbd> adjust · <kbd>Shift</kbd> larger steps</p><p><kbd>M</kbd> mode · <kbd>F</kbd> fullscreen · <kbd>Space</kbd> blackout</p></details>
      </section>
    </div>
  </section>;
}

