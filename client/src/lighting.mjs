export const MODES = ['solid', 'pulse', 'strobe', 'cycle', 'fade', 'gradient', 'flicker', 'sweep'];
export const initialLighting = () => ({
  rgb: [80, 110, 255], accent: [255, 100, 45], brightness: 35, mode: 'solid', rate: 1,
  duty: 25, maxStrobeHz: 2, transitionMs: 250, curve: 'smooth', minBrightness: 0, blackout: false, paused: false, pausedAt: null, version: 0, applyAt: 0, epoch: 0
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
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = t => t * t * (3 - 2 * t);
const ease = (t, curve) => curve === 'linear' ? t : curve === 'ease' ? (1 - Math.cos(Math.PI * t)) / 2 : smooth(t);
function noise(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
export function sampleLighting(state, now, strobeAllowed = false, displaySlot = 0) {
  if (!state || now === null || state.blackout || state.paused) return [0, 0, 0];
  const effectiveRate = state.mode === 'strobe' ? Math.min(state.rate, state.maxStrobeHz ?? 2) : state.rate;
  const phase = Math.max(0, now - state.epoch) / 1000 * effectiveRate;
  let level = state.brightness / 100;
  if (state.mode === 'pulse') {
    const floor = Math.max(0, Math.min(100, state.minBrightness ?? 0)) / 100;
    level *= floor + (1 - floor) * (1 - Math.cos(phase * Math.PI * 2)) / 2;
  }
  if (state.mode === 'strobe') {
    if (!strobeAllowed) return [0, 0, 0];
    level *= phase % 1 < state.duty / 100 ? 1 : 0;
  }
  if (state.mode === 'flicker') {
    const n = Math.floor(phase * 2), t = smooth(phase * 2 - n);
    level *= .75 + .25 * (noise(n) * (1 - t) + noise(n + 1) * t);
  }
  const accent = state.accent || [255, 100, 45];
  let rgb = state.rgb;
  if (state.mode === 'cycle') rgb = rotate(rgb, phase % 1);
  if (state.mode === 'fade') rgb = mix(rgb, accent, (1 - Math.cos(phase * Math.PI * 2)) / 2);
  if (state.mode === 'gradient' || state.mode === 'sweep') {
    const p = ((phase + (state.mode === 'sweep' ? displaySlot * .12 : 0)) % 1) * 3;
    const palette = [rgb, accent, rotate(rgb, .5)];
    rgb = mix(palette[Math.floor(p) % 3], palette[(Math.floor(p) + 1) % 3], smooth(p % 1));
  }
  return rgb.map(v => Math.round(v * level));
}
export class LightingTimeline {
  constructor() { this.reset(); }
  reset() { this.active = null; this.queue = []; this.version = -1; this.blend = null; }
  receive(state) {
    if (!state || state.version <= this.version) return;
    this.version = state.version;
    if (state.blackout) { this.active = state; this.queue = []; this.blend = null; return; }
    // Updates scheduled for the same instant supersede each other.
    if (this.queue.length && this.queue.at(-1).applyAt === state.applyAt) this.queue.pop();
    this.queue.push(state);
  }
  at(now, slot = 0) {
    if (now === null) return null;
    while (this.queue.length && this.queue[0].applyAt <= now) {
      const next = this.queue.shift();
      const gentle = s => s && !s.blackout && !s.paused && s.mode !== 'strobe';
      this.blend = gentle(this.active) && gentle(next)
        ? { from: this.sampleActive(next.applyAt, false, slot), start: next.applyAt,
            duration: next.transitionMs ?? 250, curve: next.curve ?? 'smooth' } : null;
      this.active = next;
    }
    return this.active;
  }
  sampleActive(now, allowed = false, slot = 0) {
    const target = sampleLighting(this.active, now, allowed, slot);
    if (!this.blend || now >= this.blend.start + this.blend.duration) return target;
    const t = ease(Math.max(0, Math.min(1, (now - this.blend.start) / this.blend.duration)), this.blend.curve);
    return mix(this.blend.from, target, t).map(Math.round);
  }
  sample(now, allowed = false, slot = 0) {
    if (now === null) return [0, 0, 0];
    this.at(now, slot);
    return this.sampleActive(now, allowed, slot);
  }
}
