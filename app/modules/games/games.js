// Spiele-Rahmen: Auswahl, Tisch (Lobby), Spielablauf beim Gastgeber, Anzeige bei allen.
// Jedes Spiel meldet sich in window.GAMES an (siehe g-*.js):
//   Mehrspieler: { name, group, min, max, desc, create(players, io) -> { act(pid, a), view(pid), leave?(pid) },
//                 render(root, view, ctx), event?(root, e, ctx) }
//   Solo:        { name, group: 'solo', solo: true, desc, start(root, ctx) -> stop() }   ctx.done(score)
const $ = (s) => document.querySelector(s);
const GAMES = window.GAMES;
const P = window.orbit.params;
const GROUPS = [['karten', 'Karten'], ['duell', 'Mit Freunden'], ['solo', 'Alleine – mit Bestenliste']];

let me = null;
let room = null;
let isHost = false;
let gameId = null;
let players = [];
let logic = null;
let lastView = null;
let timers = [];
let stopSolo = null;
let picker = null;
let pushQueued = false;
let prevView = null;
let voice = null;
let resultSent = false;
const away = new Map(); // Spieler mit Verbindungsabbruch -> Timer
const play = (n) => window.SFX.play(n);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
window.el = el;

function toast(text) {
  if (window.SFX && /nicht|Erst|Ungültig|geht|passt|Bitte|schon/i.test(text)) window.SFX.play('wrong');
  const t = $('#toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), 3200);
}

function show(screen) {
  for (const id of ['menu', 'lobby', 'play']) $('#' + id).classList.toggle('hidden', id !== screen);
  $('#back').classList.toggle('hidden', screen === 'menu');
}

// ------------------------------------------------------------------ Auswahl

function menu() {
  cleanup();
  gameId = null;
  $('#title').textContent = 'Spiele';
  const box = $('#menu');
  box.replaceChildren();
  const statBtn = el('button', 'btn ghost small statbtn', '📊 Statistik');
  statBtn.onclick = showStats;
  box.append(statBtn);
  for (const [g, label] of GROUPS) {
    box.append(el('h3', '', label));
    const grid = el('div', 'grid');
    for (const [id, game] of Object.entries(GAMES).filter(([, x]) => x.group === g)) {
      const tile = el('div', 'gtile');
      const ic = el('div', 'gicon', game.icon);
      tile.append(ic, el('div', 'gname', game.name), el('div', 'muted small', game.desc));
      tile.append(el('div', 'gmeta small', game.solo ? 'Solo' : game.min === game.max ? `${game.min} Spieler` : `${game.min}–${game.max} Spieler`));
      tile.onclick = () => (game.solo ? startSolo(id) : hostLobby(id));
      grid.append(tile);
    }
    box.append(grid);
  }
  show('menu');
}

function cleanup() {
  window.SFX.stopMusic();
  for (const t of timers) clearTimeout(t);
  timers = [];
  if (stopSolo) { stopSolo(); stopSolo = null; }
  if (voice) { voice.disable(); voice = null; }
  $('#voice').replaceChildren();
  for (const t of away.values()) clearTimeout(t);
  away.clear();
  if (room) { room.close(); room = null; }
  logic = null;
  lastView = null;
  players = [];
  isHost = false;
  $('#board').replaceChildren();
  $('#board').className = 'board';
  $('#over').classList.add('hidden');
}

// ------------------------------------------------------------------ Lobby (Gastgeber)

async function hostLobby(id) {
  cleanup();
  gameId = id;
  isHost = true;
  const game = GAMES[id];
  $('#title').textContent = game.name;
  $('#lobby-title').textContent = game.name;
  $('#lobby-desc').textContent = game.rules || game.desc;
  $('#lobby-host').classList.remove('hidden');
  $('#lobby-wait').classList.add('hidden');
  players = [{ id: me.id, name: me.name }];
  renderPlayers();
  show('lobby');
  room = await window.Room.host('games');
  voice = new window.Voice(room, me);
  voice.mount($('#voice'));
  room.on('join', (pid, name) => {
    if (logic && away.has(pid)) {
      // Wiedereinstieg nach Verbindungsabbruch
      clearTimeout(away.get(pid));
      away.delete(pid);
      toast(`${name} ist wieder da`);
      play('join');
      room.send(pid, { t: 'start', game: gameId, players });
      push();
      return;
    }
    if (logic && players.some((p) => p.id === pid)) { room.send(pid, { t: 'start', game: gameId, players }); push(); return; }
    if (logic) return room.send(pid, { t: 'err', text: 'Das Spiel läuft schon.' });
    if (players.length >= game.max) return room.send(pid, { t: 'err', text: 'Der Tisch ist voll.' });
    if (!players.some((p) => p.id === pid)) players.push({ id: pid, name });
    toast(`${name} ist am Tisch`);
    play('join');
    renderPlayers();
    pushLobby();
  });
  room.on('leave', (pid, name) => {
    if (logic && players.some((p) => p.id === pid)) {
      // Während des Spiels: 90 Sekunden auf Wiedereinstieg warten
      toast(`${name} hat die Verbindung verloren – warte auf Wiedereinstieg …`);
      away.set(pid, setTimeout(() => {
        away.delete(pid);
        players = players.filter((p) => p.id !== pid);
        toast(`${name} ist nicht zurückgekommen`);
        if (logic && logic.leave) { logic.leave(pid); push(); }
      }, 90000));
      return;
    }
    players = players.filter((p) => p.id !== pid);
    toast(`${name} hat den Tisch verlassen`);
    renderPlayers();
    pushLobby();
  });
  room.on('decline', (pid) => toast(`${nameOf(pid)} möchte gerade nicht`));
  room.on('msg', (pid, m) => {
    if (m.t === 'act' && logic) doAct(pid, m.a);
  });
  picker = await window.friendPicker($('#lobby-friends'), null, { multi: true });
}

let friendNames = {};
function nameOf(id) { return friendNames[id] || (players.find((p) => p.id === id) || {}).name || 'Ein Freund'; }

function renderPlayers() {
  const game = GAMES[gameId];
  $('#lobby-players').replaceChildren(...players.map((p, i) => {
    const d = el('div', 'pl');
    d.append(el('span', 'initial', (p.name || '?').charAt(0).toUpperCase()), document.createTextNode(p.name + (i === 0 ? ' (Gastgeber)' : '')));
    return d;
  }));
  if (!isHost) return;
  const n = players.length;
  const ok = n >= game.min && n <= game.max;
  $('#start').disabled = !ok;
  $('#lobby-need').textContent = ok ? `${n} Spieler bereit` : `Noch ${game.min - n} Spieler nötig – lade Freunde ein`;
}

function pushLobby() {
  if (room && isHost) room.broadcast({ t: 'lobby', game: gameId, players });
}

$('#invite').onclick = async () => {
  const sel = picker ? picker.selected : [];
  if (!sel.length) return ($('#lobby-msg').textContent = 'Wähle erst Freunde aus.');
  for (const f of sel) friendNames[f.id] = f.name;
  await room.invite(sel.map((f) => f.id), { game: gameId });
  $('#lobby-msg').textContent = `Einladung an ${sel.map((f) => f.name).join(', ')} geschickt …`;
};

$('#start').onclick = () => startGame();

function startGame() {
  const game = GAMES[gameId];
  for (const t of timers) clearTimeout(t);
  timers = [];
  $('#board').replaceChildren();
  $('#board').className = `board g-${gameId}`;
  $('#over').classList.add('hidden');
  const io = {
    players,
    update: () => push(),
    event: (e, to) => {
      if (!to || to === me.id) gameEvent(e);
      if (to && to !== me.id) room.send(to, { t: 'ev', e });
      else if (!to) room.broadcast({ t: 'ev', e });
    },
    after: (ms, fn) => {
      const t = setTimeout(() => { timers = timers.filter((x) => x !== t); fn(); push(); }, ms);
      timers.push(t);
      return t;
    },
    cancel: (t) => clearTimeout(t)
  };
  prevView = null;
  resultSent = false;
  logic = game.create(players.map((p) => ({ ...p })), io);
  room.broadcast({ t: 'start', game: gameId, players });
  show('play');
  push();
}

function push() {
  if (pushQueued) return;
  pushQueued = true;
  queueMicrotask(() => {
    pushQueued = false;
    if (!logic) return;
    for (const p of players) {
      const v = logic.view(p.id);
      if (p.id === me.id) render(v);
      else room.send(p.id, { t: 'state', v });
    }
  });
}

function doAct(pid, a) {
  try {
    logic.act(pid, a || {});
  } catch (e) {
    if (pid === me.id) toast(e.message);
    else room.send(pid, { t: 'err', text: e.message });
  }
  push();
}

// ------------------------------------------------------------------ Anzeige (alle)

const ctx = {
  get me() { return me.id; },
  get players() { return players; },
  act: (a) => (isHost ? doAct(me.id, a) : room.send({ t: 'act', a })),
  toast,
  name: (id) => (players.find((p) => p.id === id) || {}).name || '?'
};

function render(v) {
  const prev = prevView;
  prevView = v;
  lastView = v;
  const game = GAMES[gameId];
  if (prev) {
    try { if (game.sound) game.sound(prev, v, ctx, play); } catch (e) { console.error(e); }
    const turnOf = (x) => x && (x.turn !== undefined ? x.turn : x.toAct);
    if (turnOf(v) === me.id && turnOf(prev) !== me.id && !v.over) play('turn');
    if (v.over && !prev.over && !resultSent) {
      resultSent = true;
      const won = /🏆/.test(v.over) && v.over.includes(me.name);
      window.orbit.invoke('games:result', gameId, won, players.length).catch(() => {});
    }
    if (v.over && !prev.over) play(/🏆/.test(v.over) && v.over.includes(me.name) ? 'win' : /🏆/.test(v.over) ? 'lose' : 'score');
  }
  game.render($('#board'), v, ctx);
  const over = v && v.over;
  $('#over').classList.toggle('hidden', !over);
  if (over) {
    $('#over-text').textContent = over;
    $('#again').classList.toggle('hidden', !isHost);
  }
}

function gameEvent(e) {
  const game = GAMES[gameId];
  if (game.event) game.event($('#board'), e, ctx);
}

$('#again').onclick = () => { if (isHost) startGame(); };
$('#leave').onclick = () => menu();
$('#back').onclick = () => menu();

// ------------------------------------------------------------------ Gast

async function joinAsGuest() {
  gameId = P.game;
  const game = GAMES[gameId];
  if (!game) return toast('Unbekanntes Spiel – bitte Orbit aktualisieren.');
  $('#title').textContent = game.name;
  $('#lobby-title').textContent = game.name;
  $('#lobby-desc').textContent = game.rules || game.desc;
  $('#lobby-host').classList.add('hidden');
  $('#lobby-wait').classList.remove('hidden');
  $('#lobby-wait').textContent = `Verbinde mit ${P.hostName || 'Gastgeber'} …`;
  show('lobby');
  room = await window.Room.join('games', P.roomId, P.host, me.name);
  voice = new window.Voice(room, me);
  voice.mount($('#voice'));
  const timeout = setTimeout(() => { $('#lobby-wait').textContent = 'Keine Verbindung zum Gastgeber. Ist der Tisch noch offen?'; }, 15000);
  let wasLost = false;
  room.on('open', () => {
    clearTimeout(timeout);
    if (wasLost) { toast('Wieder verbunden ✓'); wasLost = false; }
    $('#lobby-wait').textContent = `Warte, bis ${P.hostName || 'der Gastgeber'} das Spiel startet …`;
  });
  room.on('lost', () => { wasLost = true; toast('Verbindung unterbrochen – verbinde neu …'); });
  room.on('close', () => { toast('Verbindung zum Tisch beendet.'); $('#lobby-wait').textContent = 'Der Tisch wurde geschlossen.'; });
  room.on('msg', (_from, m) => {
    if (m.t === 'lobby') { if (m.players.length > players.length) play('join'); players = m.players; renderPlayers(); }
    if (m.t === 'start') {
      if (players.length && $('#play').classList.contains('hidden') === false && lastView && !lastView.over) { /* Wiedereinstieg */ } else resultSent = false;
      players = m.players;
      prevView = null;
      $('#board').replaceChildren();
      $('#board').className = `board g-${gameId}`;
      $('#over').classList.add('hidden');
      show('play');
    }
    if (m.t === 'state') { if ($('#play').classList.contains('hidden')) show('play'); render(m.v); }
    if (m.t === 'ev') gameEvent(m.e);
    if (m.t === 'err') toast(m.text);
  });
}

async function showStats() {
  cleanup();
  $('#title').textContent = 'Statistik';
  const board = $('#board');
  board.className = 'board stats';
  board.replaceChildren(el('div', 'muted', 'Lade …'));
  show('play');
  try {
    const s = await window.orbit.invoke('games:stats');
    const games = Object.entries(s);
    if (!games.length) return board.replaceChildren(el('div', 'muted', 'Noch keine Spiele mit Freunden gespielt.'));
    const grid = el('div', 'statgrid');
    for (const [, g] of games) {
      const c = el('div', 'statcard');
      c.append(el('h3', '', g.name));
      for (const r of g.rows) {
        const row = el('div', `statrow${r.me ? ' me' : ''}`);
        row.append(el('span', '', r.name), el('b', '', `${r.won} Siege`), el('span', 'muted small', `${r.played} Spiele · ${Math.round((r.won / r.played) * 100)} %`));
        c.append(row);
      }
      grid.append(c);
    }
    board.replaceChildren(grid);
  } catch (e) {
    board.replaceChildren(el('div', 'muted', 'Statistik nicht erreichbar.'));
  }
}

// ------------------------------------------------------------------ Solo + Bestenliste

async function startSolo(id) {
  cleanup();
  gameId = id;
  const game = GAMES[id];
  $('#title').textContent = game.name;
  $('#board').className = `board solo g-${id}`;
  const wrap = el('div', 'solo-wrap');
  const stage = el('div', 'stage');
  const side = el('aside', 'side');
  side.append(el('h3', '', 'Bestenliste'), el('div', 'toplist', ''), el('p', 'muted small', game.help || ''));
  wrap.append(stage, side);
  $('#board').replaceChildren(wrap);
  show('play');
  loadTop(id, side.querySelector('.toplist'));
  const run = () => {
    if (stopSolo) stopSolo();
    stage.replaceChildren();
    stopSolo = game.start(stage, {
      done: async (score) => {
        if (score > 0) {
          try { await window.orbit.invoke('games:score', id, score); } catch (e) { toast(e.message); }
          loadTop(id, side.querySelector('.toplist'));
        }
        const bar = el('div', 'solo-over');
        bar.append(el('b', '', `Punkte: ${score}`));
        const again = el('button', 'btn', 'Nochmal');
        again.onclick = run;
        bar.append(again);
        stage.append(bar);
        again.focus();
      },
      toast
    });
  };
  run();
}

async function loadTop(id, box) {
  box.replaceChildren(el('div', 'muted small', 'Lade …'));
  try {
    const list = await window.orbit.invoke('games:top', id);
    box.replaceChildren(...(list.length ? list.map((r, i) => {
      const row = el('div', `toprow ${r.me ? 'me' : ''}`);
      row.append(el('span', 'rank', `${i + 1}.`), el('span', 'tname', r.name), el('b', '', String(r.score)));
      return row;
    }) : [el('div', 'muted small', 'Noch keine Punkte – sei der Erste!')]));
  } catch (e) {
    box.replaceChildren(el('div', 'muted small', 'Bestenliste nicht erreichbar.'));
  }
}

// ------------------------------------------------------------------ Ton
function soundButton() { $('#sound').textContent = window.SFX.muted ? '🔇' : '🔊'; }
$('#sound').onclick = () => { window.SFX.setMuted(!window.SFX.muted); soundButton(); if (!window.SFX.muted) window.SFX.play('click'); };
soundButton();
document.addEventListener('click', (e) => { if (e.target.closest('.btn, .gtile')) window.SFX.play('click'); }, true);

// ------------------------------------------------------------------ Start

(async () => {
  const u = await window.orbit.me();
  me = { id: u.id, name: u.displayName || u.username };
  $('#who').textContent = me.name;
  if (P.roomId) joinAsGuest();
  else menu();
})();
