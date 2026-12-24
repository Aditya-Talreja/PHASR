// Render from shared time so each display can sample the same effect independently.
export function hueRotate(rgb, turn) {
  const [r, g, b] = rgb.map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return [...rgb];
  let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h + turn * 6) % 6 + 6) % 6;
  const x = d * (1 - Math.abs(h % 2 - 1));
  const parts = [[d,x,0],[x,d,0],[0,d,x],[0,x,d],[x,0,d],[d,0,x]][Math.floor(h)];
  return parts.map(v => (v + min) * 255);
}

export function sampleColor(state, now) {
  const phase = Math.max(0, now - state.epoch) / 1000 * state.rate;
  let level = state.blackout ? 0 : state.brightness / 100;
  if (state.mode === 'pulse') level *= (1 - Math.cos(phase * Math.PI * 2)) / 2;
  if (state.mode === 'strobe') level *= phase % 1 < .25 ? 1 : 0;
  const rgb = state.mode === 'cycle' ? hueRotate(state.rgb, phase % 1) : state.rgb;
  return rgb.map(v => Math.round(v * level));
}
