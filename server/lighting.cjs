const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const defaults = () => ({
  rgb: [80, 110, 255], brightness: 35, mode: 'solid', rate: 1,
  duty: 25, maxStrobeHz: 2, blackout: false, paused: false, pausedAt: null, version: 0, applyAt: 0, epoch: 0
});
function updateLighting(previous, patch, now, leadMs = 180) {
  if (!patch || typeof patch !== 'object') return null;
  const next = { ...previous, rgb: [...previous.rgb] };
  if (Array.isArray(patch.rgb) && patch.rgb.length === 3 && patch.rgb.every(Number.isFinite)) {
    next.rgb = patch.rgb.map(v => Math.round(clamp(v, 0, 255)));
  }
  for (const [key, lo, hi] of [['brightness', 0, 100], ['rate', .25, 3], ['duty', 10, 50], ['maxStrobeHz', .5, 3]]) {
    if (Number.isFinite(patch[key])) next[key] = clamp(patch[key], lo, hi);
  }
  if (['solid', 'pulse', 'strobe', 'cycle'].includes(patch.mode)) next.mode = patch.mode;
  if (typeof patch.blackout === 'boolean') next.blackout = patch.blackout;
  if (typeof patch.paused === 'boolean') next.paused = patch.paused;
  if (next.blackout) next.paused = false;
  if (next.blackout) next.mode = 'solid';
  next.version = previous.version + 1;
  next.applyAt = next.blackout ? now : Math.max(now + leadMs, previous.applyAt);
  const restart = next.mode !== previous.mode || next.rate !== previous.rate || previous.blackout;
  next.epoch = restart ? next.applyAt : previous.epoch;
  if (next.paused && !previous.paused) next.pausedAt = next.applyAt;
  if (!next.paused && previous.paused) {
    if (!restart && previous.pausedAt !== null) next.epoch += next.applyAt - previous.pausedAt;
    next.pausedAt = null;
  }
  return next;
}
module.exports = { defaults, updateLighting };
