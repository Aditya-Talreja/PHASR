export const MODES = ['solid', 'pulse', 'strobe', 'cycle'];
export const initialLighting = () => ({
  rgb: [80, 110, 255], brightness: 35, mode: 'solid', rate: 1,
  duty: 25, maxStrobeHz: 2, blackout: false, paused: false, pausedAt: null, version: 0, applyAt: 0, epoch: 0
});
function rotate(rgb, turn) {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return rgb;
  let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h + turn * 6) % 6 + 6) % 6;
  const x = d * (1 - Math.abs(h % 2 - 1));
  return [[d,x,0],[x,d,0],[0,d,x],[0,x,d],[x,0,d],[d,0,x]][Math.floor(h)].map(v => v + min);
}
export function sampleLighting(state, now, strobeAllowed = false) {
  if (!state || now === null || state.blackout || state.paused) return [0, 0, 0];
  const effectiveRate = state.mode === 'strobe' ? Math.min(state.rate, state.maxStrobeHz ?? 2) : state.rate;
  const phase = Math.max(0, now - state.epoch) / 1000 * effectiveRate;
  let level = state.brightness / 100;
  if (state.mode === 'pulse') level *= (1 - Math.cos(phase * Math.PI * 2)) / 2;
  if (state.mode === 'strobe') {
    if (!strobeAllowed) return [0, 0, 0];
    level *= phase % 1 < state.duty / 100 ? 1 : 0;
  }
  const rgb = state.mode === 'cycle' ? rotate(state.rgb, phase % 1) : state.rgb;
  return rgb.map(v => Math.round(v * level));
}

export class LightingTimeline {
  constructor() { this.reset(); }
  reset() { this.active = null; this.queue = []; this.version = -1; }
  receive(state) {
    if (!state || state.version <= this.version) return;
    this.version = state.version;
    if (state.blackout) { this.active = state; this.queue = []; return; }
    this.queue.push(state);
  }
  at(now) {
    if (now === null) return null;
    while (this.queue.length && this.queue[0].applyAt <= now) this.active = this.queue.shift();
    return this.active;
  }
}
