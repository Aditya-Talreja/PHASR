import { sampleColor } from './engine.mjs';
const $ = id => document.getElementById(id);
const outputOnly = new URLSearchParams(location.search).has('output');
const channelColors = ['#f2777e', '#72d6a0', '#86a4ff'];
const modeNames = { solid: 'Solid', pulse: 'Pulse', strobe: 'Strobe', cycle: 'Cycle' };
const cues = [
  ['Ice blue', [80, 110, 255]], ['Hot pink', [255, 35, 125]],
  ['Amber', [255, 145, 35]], ['Mint', [30, 235, 155]]
];
const defaults = {
  red: 'KeyR', green: 'KeyG', blue: 'KeyB', master: 'KeyM', speed: 'KeyT',
  up: 'ArrowUp', down: 'ArrowDown', blackout: 'Space',
  solid: 'Digit1', pulse: 'Digit2', strobe: 'Digit3', cycle: 'Digit4',
  cue0: 'Digit5', cue1: 'Digit6', cue2: 'Digit7', cue3: 'Digit8',
  output: 'KeyO', fullscreen: 'KeyF', help: 'KeyH', feedback: 'KeyV', keymap: 'KeyK'
};
const actionNames = {
  red: 'Select red', green: 'Select green', blue: 'Select blue', master: 'Select intensity',
  speed: 'Select effect speed', up: 'Increase selected value', down: 'Decrease selected value',
  blackout: 'Toggle blackout', solid: 'Solid mode', pulse: 'Pulse mode', strobe: 'Strobe mode',
  cycle: 'Cycle mode', cue0: 'Cue · Ice blue', cue1: 'Cue · Hot pink', cue2: 'Cue · Amber',
  cue3: 'Cue · Mint', output: 'Open output window', fullscreen: 'Toggle fullscreen',
  help: 'Keyboard help', feedback: 'Toggle output feedback', keymap: 'Edit keyboard map'
};
const storageKey = 'luma.keymap.v1';
function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function loadMap() {
  const stored = readStorage(storageKey, {});
  const { modeNext, ...saved } = stored;
  const result = { ...defaults, ...saved };
  if (modeNext === 'KeyM' && result.master === 'KeyI' && result.speed === 'KeyS') {
    result.master = 'KeyM';
    result.speed = 'KeyT';
  }
  const values = Object.values(result);
  return values.length === Object.keys(defaults).length && new Set(values).size === values.length &&
    values.every(validCode) ? result : { ...defaults };
}
function validCode(code) {
  return /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space)$/.test(code);
}
function keyLabel(code) {
  return ({ Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[code] ||
    code.replace(/^(Key|Digit)/, '');
}
let bindings = loadMap();
let selected = 'red', feedback = readStorage('luma.feedback', true), capturing = null;
let latest = { rgb: [80, 110, 255], brightness: 100, mode: 'solid', rate: 1, blackout: false,
  preset: 'none', epoch: Date.now(), applyAt: Date.now(), revision: 0 };
let active = latest, scheduled = [], offset = 0, connected = false, lastRevision = -1;
let pending = {}, inFlight = null, sendTimer, toastTimer;
const channelInputs = [], channelValues = [];
const clock = () => performance.timeOrigin + performance.now();
const draft = () => ({ ...latest, ...(inFlight || {}), ...pending });
const hex = rgb => '#' + rgb.map(n => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase();
const icon = id => '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg>';

function queue(patch) {
  if (!connected) { toast('Disconnected · command not sent'); return; }
  Object.assign(pending, patch);
  renderControls(draft());
  if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; flush(); }, 25);
}
async function flush() {
  if (inFlight || !Object.keys(pending).length) return;
  const patch = pending;
  pending = {};
  inFlight = patch;
  try {
    const response = await fetch('/api/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
    });
    if (!response.ok) throw Error('Command failed');
    receive((await response.json()).state);
  } catch {
    toast('Command failed');
    pending = {};
  } finally {
    inFlight = null;
    renderControls(draft());
    if (Object.keys(pending).length) flush();
  }
}
function receive(state) {
  if (state.revision <= lastRevision) return;
  lastRevision = state.revision;
  latest = state;
  // A priority blackout can arrive ahead of an older scheduled change.
  scheduled = scheduled.filter(s => (s.applyAt ?? s.epoch) < (state.applyAt ?? state.epoch));
  scheduled.push(state);
  renderControls(draft());
}
function connection(ok, count = 0) {
  connected = ok;
  $('connection').classList.toggle('offline', !ok);
  $('connection').querySelector('span').textContent = ok ? 'Online · ' + count : 'Offline';
  if (!ok) {
    pending = {};
    if (!outputOnly) renderControls(latest);
  }
}
function fill(input) {
  const percent = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
  input.style.setProperty('--fill', percent + '%');
}
function renderControls(s) {
  if (outputOnly) return;
  channelInputs.forEach((input, i) => {
    input.value = s.rgb[i];
    channelValues[i].textContent = String(s.rgb[i]).padStart(3, '0');
    fill(input);
  });
  $('brightness').value = s.brightness; fill($('brightness'));
  $('brightnessValue').textContent = Math.round(s.brightness) + '%';
  $('rate').value = s.rate; fill($('rate'));
  $('rateValue').textContent = Number(s.rate).toFixed(2) + ' Hz';
  $('hex').textContent = hex(s.rgb);
  $('swatch').style.background = hex(s.rgb);
  $('blackout').classList.toggle('active', s.blackout);
  $('blackout').querySelector('b').textContent = s.blackout ? 'Release blackout' : 'Blackout';
  $('outputStatus').classList.toggle('offline', s.blackout || !connected);
  $('outputStatus').innerHTML = '<i></i> ' + (!connected ? 'Offline' : s.blackout ? 'Blackout' : 'Active');
  $('modeLabel').textContent = modeNames[s.mode];
  document.querySelectorAll('.mode').forEach(b => b.classList.toggle('active', b.dataset.mode === s.mode));
  document.querySelectorAll('.cue').forEach(b => b.classList.toggle('active', b.dataset.cue === s.preset));
  document.querySelectorAll('.channel').forEach((b, i) => b.classList.toggle('selected', ['red','green','blue'][i] === selected));
}
function select(value) { selected = value; renderControls(draft()); }
function setChannel(i, value) {
  const rgb = [...draft().rgb];
  rgb[i] = Math.max(0, Math.min(255, Math.round(value)));
  queue({ rgb, preset: 'none' });
}
function nudge(direction, large) {
  const s = draft();
  if (selected === 'master') {
    const step = large ? 10 : 2;
    queue({ brightness: Math.max(0, Math.min(100, s.brightness + direction * step)) });
  } else if (selected === 'speed') {
    const step = large ? .5 : .15;
    queue({ rate: Math.round(Math.max(.25, Math.min(3, s.rate + direction * step)) * 100) / 100 });
  }
  else {
    const i = ['red', 'green', 'blue'].indexOf(selected);
    setChannel(i, s.rgb[i] + direction * (large ? 25 : 5));
  }
}
function toast(message) {
  if (!outputOnly || !feedback || draft().blackout || !connected) return;
  $('outputToast').textContent = message;
  $('outputToast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('outputToast').classList.remove('visible'), 1300);
}
function openOutput() {
  const popup = window.open('/?output=1', '_blank', 'popup,width=1000,height=700');
  if (!popup && !outputOnly) $('outputNotice').textContent = 'Output blocked. Allow pop-ups for this address.';
}
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => toast('Fullscreen unavailable'));
}
function run(action, large = false) {
  if (['red','green','blue','master','speed'].includes(action)) {
    select(action); toast(actionNames[action]); return;
  }
  if (action === 'up' || action === 'down') {
    nudge(action === 'up' ? 1 : -1, large);
    const s = draft(), i = ['red','green','blue'].indexOf(selected);
    toast(selected + ' · ' + (i >= 0 ? s.rgb[i] : selected === 'master' ? s.brightness + '%' : s.rate.toFixed(2) + ' Hz'));
  } else if (action === 'blackout') {
    const blackout = !draft().blackout;
    queue({ blackout }); toast(blackout ? 'Blackout' : 'Output active');
  } else if (action in modeNames) {
    queue({ mode: action, blackout: false }); toast(modeNames[action]);
  } else if (action.startsWith('cue')) {
    const i = Number(action.slice(3));
    queue({ rgb: cues[i][1], preset: String(i), mode: 'solid', blackout: false }); toast(cues[i][0]);
  } else if (action === 'output') openOutput();
  else if (action === 'fullscreen') fullscreen();
  else if (action === 'help') {
    if (outputOnly) {
      if (!draft().blackout && connected) { renderHelp(); $('outputHelp').hidden = !$('outputHelp').hidden; }
    }
    else openKeys();
  } else if (action === 'keymap') openKeys();
  else if (action === 'feedback') {
    feedback = !feedback; writeStorage('luma.feedback', feedback);
    if (feedback) toast('Output feedback on');
    else $('outputToast').classList.remove('visible');
  }
}

function renderHelp() {
  $('outputKeys').replaceChildren();
  for (const [action, name] of Object.entries(actionNames)) {
    const row = document.createElement('div'); row.className = 'help-line';
    const label = document.createElement('span'); label.textContent = name;
    const key = document.createElement('kbd'); key.textContent = keyLabel(bindings[action]);
    row.append(label, key); $('outputKeys').append(row);
  }
  $('outputHelp').querySelector('p').textContent = 'Press ' + keyLabel(bindings.help) + ' to close. Hold Shift to adjust by 10×.';
}
function renderKeys() {
  $('keyRows').replaceChildren();
  for (const [action, name] of Object.entries(actionNames)) {
    const row = document.createElement('div'); row.className = 'key-row';
    const label = document.createElement('span'); label.textContent = name;
    const button = document.createElement('button'); button.textContent = keyLabel(bindings[action]);
    button.classList.toggle('capturing', capturing === action);
    button.onclick = () => { capturing = action; renderKeys(); $('keyNotice').textContent = 'Press a key for ' + name + '.'; };
    row.append(label, button); $('keyRows').append(row);
  }
}
function openKeys() {
  if (outputOnly && (draft().blackout || !connected)) return;
  capturing = null; renderKeys(); $('keyNotice').textContent = ''; $('keysDialog').showModal();
}
function updateBindingLabels() {
  if (!outputOnly) {
    document.querySelectorAll('[data-binding]').forEach(el => { el.textContent = keyLabel(bindings[el.dataset.binding]); });
  }
  renderHelp();
}
window.addEventListener('storage', e => {
  if (e.key === storageKey) { bindings = loadMap(); updateBindingLabels(); }
  if (e.key === 'luma.feedback') feedback = readStorage('luma.feedback', true);
});
$('resetKeys').onclick = () => {
  bindings = { ...defaults }; capturing = null; writeStorage(storageKey, bindings);
  renderKeys(); updateBindingLabels(); $('keyNotice').textContent = 'Defaults restored.';
};
document.querySelectorAll('.close').forEach(b => b.onclick = () => { capturing = null; b.closest('dialog').close(); });
$('keysDialog').addEventListener('close', () => { capturing = null; });
document.addEventListener('keydown', e => {
  if (capturing) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { capturing = null; renderKeys(); $('keyNotice').textContent = 'Cancelled.'; return; }
    if (e.ctrlKey || e.metaKey || e.altKey || !validCode(e.code)) {
      $('keyNotice').textContent = 'Choose a letter, number, arrow or Space.'; return;
    }
    if (Object.entries(bindings).some(([a, code]) => a !== capturing && code === e.code)) {
      $('keyNotice').textContent = 'That key is already assigned.'; return;
    }
    bindings[capturing] = e.code; capturing = null; writeStorage(storageKey, bindings);
    renderKeys(); updateBindingLabels(); $('keyNotice').textContent = 'Binding saved.'; return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') ||
      (e.target instanceof Element && e.target.matches('textarea,select,input:not([type="range"])'))) return;
  const action = Object.keys(bindings).find(a => bindings[a] === e.code);
  if (!action) return;
  e.preventDefault();
  if (e.repeat && !['up','down'].includes(action)) return;
  run(action, e.shiftKey);
}, true);

if (outputOnly) {
  document.body.classList.add('output-only');
  $('console').hidden = true; $('output').hidden = false;
  $('output').addEventListener('dblclick', fullscreen);
} else {
  ['red','green','blue'].forEach((name, i) => {
    const row = document.createElement('div'); row.className = 'channel';
    row.style.setProperty('--channel', channelColors[i]);
    row.innerHTML = '<div class="channel-top"><span class="channel-name"><i></i>' + name[0].toUpperCase() + name.slice(1) +
      '</span><output></output></div><input type="range" min="0" max="255" aria-label="' + name + ' channel">';
    const input = row.querySelector('input');
    input.onfocus = () => select(name);
    input.oninput = () => setChannel(i, Number(input.value));
    channelInputs.push(input); channelValues.push(row.querySelector('output')); $('channels').append(row);
  });
  Object.keys(modeNames).forEach((mode, i) => {
    const b = document.createElement('button'); b.className = 'mode'; b.dataset.mode = mode;
    b.innerHTML = icon(mode) + '<span>' + modeNames[mode] + '</span><kbd data-binding="' + mode + '"></kbd>';
    b.onclick = () => run(mode); $('modes').append(b);
  });
  cues.forEach(([name, rgb], i) => {
    const b = document.createElement('button'); b.className = 'cue'; b.dataset.cue = String(i);
    b.innerHTML = '<span class="cue-color" style="background:' + hex(rgb) + '"></span><span class="cue-name">' +
      name + '<kbd data-binding="cue' + i + '"></kbd></span>';
    b.onclick = () => run('cue' + i); $('cues').append(b);
  });
  $('brightness').onfocus = () => select('master');
  $('rate').onfocus = () => select('speed');
  $('brightness').oninput = e => queue({ brightness: Number(e.target.value) });
  $('rate').oninput = e => queue({ rate: Number(e.target.value) });
  $('blackout').onclick = () => run('blackout');
  $('openOutput').onclick = openOutput;
  $('network').onclick = () => {
    $('networkInfo').textContent = 'Current address\n' + location.origin + '\nTransport: server-sent events';
    $('networkDialog').showModal();
  };
  $('keymap').onclick = $('editKeys').onclick = openKeys;
}
updateBindingLabels();
renderControls(latest);

async function syncClock() {
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    try {
      const start = clock();
      const r = await fetch('/api/clock', { cache: 'no-store' });
      const { now } = await r.json();
      const end = clock();
      if (end - start < best) { best = end - start; offset = now - (start + end) / 2; }
    } catch { return; }
  }
}
syncClock();
setInterval(syncClock, 15000);
const events = new EventSource('/api/events');
events.onopen = () => { lastRevision = -1; scheduled = []; };
events.onmessage = e => {
  const data = JSON.parse(e.data);
  connection(true, data.clients); receive(data.state);
};
events.onerror = () => connection(false);

let lastColor = '', wasDark = null;
function frame() {
  const now = clock() + offset;
  while (scheduled.length && (scheduled[0].applyAt ?? scheduled[0].epoch) <= now) active = scheduled.shift();
  if (outputOnly) {
    const dark = !connected || active.blackout || draft().blackout;
    if (dark !== wasDark) {
      document.body.classList.toggle('output-dark', dark);
      if (dark) {
        $('outputHelp').hidden = true;
        $('outputToast').classList.remove('visible');
        if ($('keysDialog').open) $('keysDialog').close();
      }
      wasDark = dark;
    }
  }
  const rgb = sampleColor(active, now);
  const color = outputOnly && !connected ? 'black' : 'rgb(' + rgb.join(',') + ')';
  if (color !== lastColor) {
    $(outputOnly ? 'outputColor' : 'preview').style.backgroundColor = color;
    lastColor = color;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
