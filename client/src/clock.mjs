// All timestamps are milliseconds on monotonic clocks, never wall time.
export function calculateSample(t1, t2, t3, t4) {
  if (![t1, t2, t3, t4].every(Number.isFinite) || t4 < t1 || t3 < t2) return null;
  const rtt = (t4 - t1) - (t3 - t2);
  if (rtt < 0) return null;
  return { rtt, offset: ((t2 - t1) + (t3 - t4)) / 2 };
}

export class ClockEstimate {
  constructor() { this.reset(); }
  reset() {
    this.samples = [];
    this.rtt = null;
    this.anchor = null;
    this.anchorOffset = 0;
    this.drift = 0;
    this.driftReady = false;
    this.appliedOffset = null;
    this.lastLocal = null;
    this.lastServer = null;
  }
  add(sample, localTime) {
    if (!sample || !Number.isFinite(sample.offset) || !Number.isFinite(sample.rtt) ||
        sample.rtt < 0 || !Number.isFinite(localTime)) return false;
    if (this.samples.length && localTime < this.samples.at(-1).time) return false;
    this.samples.push({ ...sample, time: localTime });
    this.samples = this.samples.filter(s => localTime - s.time <= 120000).slice(-64);
    const ranked = [...this.samples].sort((a, b) => a.rtt - b.rtt);
    this.rtt = ranked[0].rtt;
    // Prefer samples close to the best observed path delay.
    let chosen = ranked.filter(s => s.rtt <= this.rtt + Math.max(2, this.rtt * .25));
    if (chosen.length < Math.min(3, ranked.length)) chosen = ranked.slice(0, 3);
    const fit = points => {
      let weight = 0, x = 0, y = 0;
      for (const s of points) {
        const w = 1 / (1 + s.rtt) ** 2;
        weight += w; x += w * (s.time - localTime); y += w * s.offset;
      }
      x /= weight; y /= weight;
      let xx = 0, xy = 0;
      for (const s of points) {
        const w = 1 / (1 + s.rtt) ** 2;
        const dx = s.time - localTime - x;
        xx += w * dx * dx; xy += w * dx * (s.offset - y);
      }
      const slope = xx > 0 ? xy / xx : 0;
      return { offset: y - slope * x, slope };
    };
    // Reject offset outliers among low-delay observations before fitting drift.
    const median = values => {
      const sorted = [...values].sort((a, b) => a - b);
      const m = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
    };
    if (chosen.length >= 5) {
      const offsets = chosen.map(s => s.offset - this.drift * (s.time - localTime));
      const center = median(offsets);
      const spread = median(offsets.map(v => Math.abs(v - center)));
      const filtered = chosen.filter((s, i) => Math.abs(offsets[i] - center) <= Math.max(1, 3 * spread));
      if (filtered.length >= 4) chosen = filtered;
    }
    const span = Math.max(...chosen.map(s => s.time)) - Math.min(...chosen.map(s => s.time));
    const model = fit(chosen);
    if (chosen.length >= 6 && span >= 20000) {
      this.driftReady = true;
      const bounded = Math.max(-.0002, Math.min(.0002, model.slope));
      this.drift += (bounded - this.drift) * .25;
    }
    // Re-anchor using the bounded drift instead of an unstable short-window slope.
    let weight = 0, offset = 0;
    for (const s of chosen) {
      const w = 1 / (1 + s.rtt) ** 2;
      weight += w; offset += w * (s.offset - this.drift * (s.time - localTime));
    }
    this.anchor = localTime;
    this.anchorOffset = offset / weight;
    return true;
  }
  now(localTime) {
    if (!Number.isFinite(localTime) || this.samples.length < 4) return null;
    const target = this.anchorOffset + this.drift * (localTime - this.anchor);
    if (this.appliedOffset === null) this.appliedOffset = target;
    else {
      if (localTime <= this.lastLocal) return this.lastServer;
      // Slew corrections at up to 20 ms/s to keep the shared timeline monotonic.
      const limit = (localTime - this.lastLocal) * .02;
      this.appliedOffset += Math.max(-limit, Math.min(limit, target - this.appliedOffset));
    }
    this.lastLocal = localTime;
    this.lastServer = localTime + this.appliedOffset;
    return this.lastServer;
  }
  status() {
    return { phase: this.samples.length >= 4 ? 'synced' : 'syncing', rtt: this.rtt,
      samples: this.samples.length, driftPpm: Math.round(this.drift * 1e6), driftReady: this.driftReady };
  }
}

// Probe rapidly on connection, then periodically to track clock drift.
export function startClockSync(socket, onStatus) {
  const estimate = new ClockEstimate();
  let timer = null;
  let generation = 0;
  let lastReply = null;
  const publish = () => onStatus(estimate.status());
  function reset() {
    generation++;
    clearTimeout(timer);
    estimate.reset();
    lastReply = null;
    onStatus({ phase: 'offline', rtt: null, samples: 0 });
  }
  function probe() {
    if (!socket.connected) return;
    if (lastReply !== null && performance.now() - lastReply > 20000) {
      estimate.reset();
      publish();
    }
    const current = generation;
    const t1 = performance.now();
    socket.timeout(3000).emit('clock:probe', {}, (error, reply) => {
      const t4 = performance.now();
      if (current !== generation || !socket.connected || error || !reply) return;
      if (estimate.add(calculateSample(t1, reply.t2, reply.t3, t4), (t1 + t4) / 2)) {
        lastReply = t4;
        publish();
      }
    });
    timer = setTimeout(probe, estimate.samples.length < 8 ? 150 : 2000);
  }
  function connect() { reset(); publish(); probe(); }
  function visibility() { if (!document.hidden && socket.connected) connect(); }
  socket.on('connect', connect);
  socket.on('disconnect', reset);
  document.addEventListener('visibilitychange', visibility);
  if (socket.connected) connect();
  return {
    now: () => estimate.now(performance.now()),
    stop() {
      generation++;
      clearTimeout(timer);
      socket.off('connect', connect);
      socket.off('disconnect', reset);
      document.removeEventListener('visibilitychange', visibility);
    }
  };
}
