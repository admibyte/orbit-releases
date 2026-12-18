// Sprachchat-Fenster: anrufen, annehmen, Teilnehmer mit Sprech-Anzeige, stumm/Ton aus, dazuholen, auflegen.
const $ = (s) => document.querySelector(s);
const P = window.orbit.params;
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const show = (id) => { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); };

let me = null;
let friends = [];
let room = null;
let voice = null;
let picker = null;
let addPicker = null;
let started = 0;
const ringing = new Map(); // id -> { name, state: 'ring'|'declined'|'gone', t }
let focus = null;          // wessen Bildschirm groß gezeigt wird
let stageStream = null;
let cfg = null;

const nameOf = (id) => { const f = friends.find((x) => x.id === id); return f ? f.name : (voice && (voice.members.find((m) => m.id === id) || {}).name) || 'Freund'; };

async function init() {
  me = await window.orbit.me();
  me = { id: me.id, name: me.displayName || me.username };
  friends = await window.orbit.friends().catch(() => []);
  cfg = await window.orbit.audio().catch(() => null);
  window.orbit.onAudio((c) => { cfg = c; renderMode(); });
  if (P.roomId) return joinCall();
  if (P.dial) return startCall(P.dial.split(',').filter(Boolean));   // aus dem Treffpunkt gestartet
  dial();
}
// Weitere Leute dazuholen (z.B. aus dem Treffpunkt): als Gastgeber selbst einladen, sonst den Gastgeber bitten
window.orbit.on('voicechat:invite', (ids) => {
  if (!room || !voice || !Array.isArray(ids)) return;
  if (room.host) invite(ids); else room.send({ t: 'invite', ids });
});

// ---------------------------------------------------------------- Anrufen
async function dial() {
  show('dial');
  renderMode();
  picker = await window.friendPicker($('#friends'), null, { multi: true });
}
$('#callBtn').onclick = async () => {
  const sel = picker ? picker.selected : [];
  if (!sel.length) { $('#dialMsg').textContent = 'Wähle mindestens einen Freund aus.'; return; }
  startCall(sel.map((f) => f.id));
};
async function startCall(ids) {
  show('dial');
  $('#dialMsg').textContent = '';
  room = await window.Room.host('voicechat');
  setupVoice();
  if (!(await voice.enable())) { $('#dialMsg').textContent = voice.error; return; }
  room.on('join', (pid) => { ringing.delete(pid); render(); });
  room.on('leave', () => render());
  room.on('decline', (pid) => { ringing.set(pid, { name: nameOf(pid), state: 'declined', t: Date.now() }); render(); setTimeout(() => { const r = ringing.get(pid); if (r && r.state === 'declined') { ringing.delete(pid); render(); } }, 6000); });
  room.on('msg', (from, m) => { if (m.t === 'invite' && Array.isArray(m.ids)) invite(m.ids); });
  invite(ids);
  startTalk();
}

function invite(ids) {
  ids = ids.filter((id) => id !== me.id && !voice.members.some((m) => m.id === id) && (ringing.get(id) || {}).state !== 'ring');
  if (!ids.length) return;
  for (const id of ids) {
    ringing.set(id, { name: nameOf(id), state: 'ring', t: Date.now() });
    setTimeout(() => { const r = ringing.get(id); if (r && r.state === 'ring') { ringing.delete(id); render(); } }, 42000);
  }
  room.invite(ids, { count: voice.members.length + ids.length });
  render();
}

// ---------------------------------------------------------------- Annehmen
async function joinCall() {
  show('talk');
  $('#title').textContent = `Sprachchat mit ${P.hostName || 'Freund'}`;
  $('#sub').textContent = 'Verbinde …';
  room = await window.Room.join('voicechat', P.roomId, P.host, me.name);
  setupVoice();
  room.on('open', async () => { if (!voice.on) await voice.enable(); render(); });
  room.on('lost', () => { $('#sub').textContent = 'Verbindung unterbrochen – verbinde neu …'; });
  room.on('msg', (_f, m) => { if (m.t === 'end') endCall('Der Anrufer hat aufgelegt.'); });
  room.on('close', () => endCall('Das Gespräch wurde beendet.'));
  startTalk();
}

// ---------------------------------------------------------------- Gespräch
function setupVoice() {
  voice = new window.Voice(room, me);
  voice.onUpdate = () => render();
}
function startTalk() {
  show('talk');
  started = Date.now();
  window.orbit.invoke('voicechat:inCall', true).catch(() => {});
  render();
}
setInterval(() => {
  if (!started) return;
  const s = Math.floor((Date.now() - started) / 1000);
  $('#timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);

function render() {
  if (!voice) return;
  const others = voice.members.filter((m) => m.id !== me.id);
  $('#title').textContent = others.length ? `Sprachchat mit ${others.map((m) => m.name).join(', ')}` : room && room.host ? 'Sprachchat' : `Sprachchat mit ${P.hostName || 'Freund'}`;
  const ringingNow = [...ringing.values()].filter((r) => r.state === 'ring');
  $('#sub').textContent = !voice.on ? 'Verbinde …' : others.length ? `${others.length + 1} im Gespräch` : ringingNow.length ? 'Klingelt …' : 'Warte auf die anderen …';
  const box = $('#people');
  const cards = [];
  // Wer zeigt gerade seinen Bildschirm?
  const lives = voice.members.filter((m) => (m.id === me.id ? voice.screen : m.live)).map((m) => m.id);
  if (voice.screen && !lives.includes(me.id)) lives.push(me.id);
  if (!lives.includes(focus)) focus = lives.find((id) => id !== me.id) || lives[0] || null;
  renderStage();
  const card = (id, name, state, extra) => {
    const live = lives.includes(id);
    const c = el('div', `person ${state || ''}${voice.speaking.has(id) ? ' talk' : ''}${live ? ' islive' : ''}${focus === id ? ' focus' : ''}`);
    const av = el('div', 'av', (name || '?').charAt(0).toUpperCase());
    c.append(av, el('div', 'pname', id === me.id ? `${name} (du)` : name));
    if (live) {
      c.append(el('span', 'live', 'LIVE'));
      c.title = 'Klicken, um diesen Bildschirm groß zu sehen';
      c.onclick = () => { focus = id; render(); };
    }
    if (extra) c.append(el('div', 'pstate small', extra));
    return c;
  };
  cards.push(card(me.id, me.name, voice.muted ? 'muted' : '', voice.deaf ? '🔈 Ton aus' : voice.muted ? '🔇 stumm' : null));
  for (const m of others) {
    const st = voice.state(m.id);
    cards.push(card(m.id, m.name, st === 'ok' ? '' : 'wait', st === 'ok' ? null : 'verbindet …'));
  }
  for (const [id, r] of ringing) if (!voice.members.some((m) => m.id === id)) cards.push(card(id, r.name, r.state, r.state === 'ring' ? '📞 klingelt …' : '✖ abgelehnt'));
  box.replaceChildren(...cards);
  box.dataset.n = Math.min(cards.length, 6);
  $('#mic').classList.toggle('off', voice.muted);
  $('#mic').textContent = voice.muted ? '🔇' : '🎙️';
  $('#mic').classList.toggle('live', voice.gate && !voice.muted);
  $('#deaf').classList.toggle('off', voice.deaf);
  $('#screenBtn').classList.toggle('sharing', Boolean(voice.screen));
  $('#screenBtn').title = voice.screen ? 'Bildschirm nicht mehr zeigen' : 'Bildschirm zeigen';
  renderMode();
}

function renderStage() {
  const stream = focus ? voice.screenOf(focus) : null;
  document.body.classList.toggle('staged', Boolean(focus));
  $('#stage').classList.toggle('hidden', !focus);
  if (!focus) { if (stageStream) { $('#stageVideo').srcObject = null; stageStream = null; } return; }
  const name = focus === me.id ? 'Du zeigst deinen Bildschirm – so sehen ihn die anderen' : `${nameOf(focus)} zeigt den Bildschirm`;
  $('#stageName').textContent = stream ? name : `${name} – verbinde …`;
  if (stream !== stageStream) { stageStream = stream; $('#stageVideo').srcObject = stream; }
  if (stream && focus !== me.id) window.orbit.invoke('voicechat:grow').catch(() => {});
}

function renderMode() {
  const c = cfg || {};
  const text = c.mode === 'ptt'
    ? (c.pttKey && c.pttKey.vk ? `Push-to-Talk: halte „${c.pttKey.label}“ gedrückt zum Sprechen` : 'Push-to-Talk ist an, aber noch keine Taste festgelegt – unter ⚙️ einstellen')
    : c.mode === 'open' ? 'Mikrofon ist immer offen' : 'Sprachaktivierung: wird übertragen, sobald du sprichst';
  $('#mode').textContent = text;
  $('#modeInfo').textContent = `${text} · ändern unter Einstellungen → Sprache & Audio`;
}

$('#mic').onclick = () => voice && voice.toggleMute();
$('#deaf').onclick = () => voice && voice.toggleDeaf();
$('#set').onclick = () => window.orbit.invoke('voicechat:settings');

// ---------------------------------------------------------------- Bildschirm zeigen
$('#screenBtn').onclick = async () => {
  if (!voice || !voice.on) return;
  if (voice.screen) { voice.stopScreen(); return; }
  $('#srcErr').textContent = '';
  $('#srcPanel').classList.remove('hidden');
  const box = $('#sources');
  box.replaceChildren(el('div', 'small muted', 'Lade …'));
  let list = [];
  try { list = await window.orbit.invoke('voicechat:sources'); } catch (e) { $('#srcErr').textContent = String(e.message || e); }
  box.replaceChildren(...list.map((src) => {
    const c = el('div', 'src');
    if (src.thumb) { const img = document.createElement('img'); img.src = src.thumb; c.append(img); } else c.append(el('div', 'nothumb', '🖥️'));
    c.append(el('div', 'sname', `${src.screen ? '🖥 ' : '🗔 '}${src.name}`));
    c.title = src.name;
    c.onclick = () => startShare(src);
    return c;
  }));
};
$('#srcCancel').onclick = () => $('#srcPanel').classList.add('hidden');

function testStream() {
  // Nur für automatische Tests: bewegtes Testbild
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const g = c.getContext('2d');
  setInterval(() => { g.fillStyle = `hsl(${Date.now() / 10 % 360},70%,50%)`; g.fillRect(0, 0, 640, 360); }, 50);
  return c.captureStream(20);
}
async function startShare(src) {
  const [w, fps] = $('#srcQ').value.split('/').map(Number);
  try {
    const stream = src.id === 'test:fake' ? testStream() : await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: w, maxHeight: Math.round(w * 9 / 16), maxFrameRate: fps } }
    });
    const track = stream.getVideoTracks()[0];
    if (track) track.contentHint = fps >= 60 ? 'motion' : 'detail';
    $('#srcPanel').classList.add('hidden');
    voice.startScreen(stream);
    focus = me.id;
    render();
  } catch (e) {
    $('#srcErr').textContent = 'Konnte nicht aufnehmen: ' + (e.message || e);
  }
}
$('#stageFull').onclick = () => $('#stageVideo').requestFullscreen().catch(() => {});
$('#stageVideo').ondblclick = () => (document.fullscreenElement ? document.exitFullscreen() : $('#stageVideo').requestFullscreen().catch(() => {}));
$('#hang').onclick = () => hangup();
$('#add').onclick = async () => {
  $('#addBox').classList.toggle('hidden');
  if (!$('#addBox').classList.contains('hidden')) {
    addPicker = await window.friendPicker($('#addFriends'), null, { multi: true });
  }
};
$('#addCancel').onclick = () => $('#addBox').classList.add('hidden');
$('#addGo').onclick = () => {
  const ids = addPicker ? addPicker.selected.map((f) => f.id) : [];
  $('#addBox').classList.add('hidden');
  if (!ids.length) return;
  if (room.host) invite(ids);
  else room.send({ t: 'invite', ids }); // Gäste bitten den Anrufer, einzuladen
};

function hangup() {
  if (room && room.host) { try { room.broadcast({ t: 'end' }); } catch {} }
  endCall('Du hast aufgelegt.');
}
function endCall(text) {
  if (voice) voice.disable();
  if (room) { try { room.close(); } catch {} }
  voice = null;
  room = null;
  started = 0;
  ringing.clear();
  window.orbit.invoke('voicechat:inCall', false).catch(() => {});
  $('#endText').textContent = text;
  show('ended');
}
$('#again').onclick = () => { location.href = 'call.html'; };
$('#closeWin').onclick = () => window.close();
window.addEventListener('beforeunload', () => { if (room && room.host) { try { room.broadcast({ t: 'end' }); } catch {} } });
document.addEventListener('keydown', (e) => {
  if (e.key === 'm' && e.ctrlKey && voice) voice.toggleMute();
  if (e.key === 'Escape') $('#srcPanel').classList.add('hidden');
});
init();
