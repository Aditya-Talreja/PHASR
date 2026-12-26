import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';


export const LightOutput = forwardRef(function LightOutput({ timeline, clock, lighting, connected, serverReady, localDisplay, displaySlot = 0, calibration = 100, onClose, onOpenChange }, ref) {
  const element = useRef(null);
  const surface = useRef(null);
  const live = useRef(false);
  const [open, setOpen] = useState(false);
  const [showReadout, setShowReadout] = useState(false);
  const rgbLabel = lighting?.rgb?.join(' / ') || '';
  live.current = connected && open;
  function close() {
    live.current = false;
    setOpen(false);
    onOpenChange?.(false);
    if (document.fullscreenElement === element.current) document.exitFullscreen().catch(() => {});
    onClose?.();
  }
  useImperativeHandle(ref, () => ({
    open() {
      if (open) { close(); return; }
      flushSync(() => { setOpen(true); onOpenChange?.(true); });
      const request = element.current?.requestFullscreen?.();
      request?.catch(() => {}); // The overlay remains usable if fullscreen is unavailable.
    },
    close
  }));
useEffect(() => {
    if (!open || !connected || !lighting || lighting.blackout || lighting.paused) {
      setShowReadout(false);
      return;
    }
    setShowReadout(true);
    const timer = setTimeout(() => setShowReadout(false), 1800);
    return () => clearTimeout(timer);
  }, [open, connected, lighting?.mode, rgbLabel, lighting?.blackout, lighting?.paused]);
  useEffect(() => {
    function fullscreenChanged() {
      if (!document.fullscreenElement && open) close();
    }
    function key(e) {
      if (open && (e.key === 'Escape' || (localDisplay && e.code === 'Space'))) {
        e.preventDefault(); close();
      }
    }
    document.addEventListener('fullscreenchange', fullscreenChanged);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', fullscreenChanged);
      document.removeEventListener('keydown', key);
    };
  }, [open, localDisplay]);
  useEffect(() => {
    if (!open) return;
    let frame, previous = '';
    function draw() {
      const now = clock.current?.now() ?? null;
      const rgb = live.current && !document.hidden ? timeline.current.sample(now, true, displaySlot).map(v => Math.round(v * calibration / 100)) : [0, 0, 0];
      const color = 'rgb(' + rgb.join(',') + ')';
      if (color !== previous && surface.current) { surface.current.style.backgroundColor = color; previous = color; }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [open, clock, timeline, displaySlot, calibration]);
  return <div ref={element} className="light-output" hidden={!open} aria-label="Fullscreen lighting output">
    <div ref={surface} className="light-surface" />
    {open && showReadout && connected && lighting && !lighting.blackout && !lighting.paused &&
      <div className="output-readout" aria-hidden="true"><span>{lighting?.mode === 'cycle' ? 'Color cycle' : lighting?.mode}</span><i />RGB {rgbLabel}</div>}
    {open && (!connected || !serverReady) &&
      <div className="output-notice">
        <h2>{!connected ? 'Connection lost' : 'Lighting server needs a restart'}</h2>
        <p>{!connected ? 'Output is stopped until the connection returns.' : 'Restart the PHASR development server, then create a new room.'}</p>
        <button className="secondary" onClick={close}>Exit output</button>
      </div>}
    {open && <button className="output-exit" onClick={close}>Exit output · Esc</button>}
  </div>;
});


