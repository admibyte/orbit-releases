// Orbit fürs Handy: die "Hülle" übernimmt, was am PC der Hauptteil von Orbit macht –
// Anmeldung, Signale zwischen Freunden, Anrufe annehmen, Benachrichtigungen. Die eigentlichen Seiten
// (Treffpunkt, Sprachchat, Spiele, Rezepte) laufen unverändert in eingebetteten Rahmen und reden über
// window.parent.OrbitHost mit der Hülle (siehe bridge.js).
(() => {
  const SB_URL = 'https://fmfmhxrmrbkzuyozinws.supabase.co';
  const SB_KEY = 'sb_publishable_unHzLkq8Fs2KdJKIqFooeQ_6DLRRA9P';
  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const VERSION = '0.1.0';
  const $ = (s) => document.querySelector(s);
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  }
  let toastT = 0;
  function toast(t, err = false) { const x = $('#toast'); x.textContent = t; x.className = `toast${err ? ' err' : ''}`; clearTimeout(toastT); toastT = setTimeout(() => x.classList.add('hidden'), err ? 6000 : 3000); }

  const sb = (window.OrbitTestBackend || window.supabase).createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'orbit-app' }
  });
  let session = null;
  let me = null;

  // ================================================================ Rahmen (Seiten) und Reiter
  const frames = {}; // name -> { el, listeners: Map(channel -> [fn]) }
  const SRC = { meet: 'modules/meet/meet.html', call: 'modules/voicechat/call.html', games: 'modules/games/games.html', recipes: '../rezepte/' };
  let tab = 'meet';

  function frameOf(win) { return Object.values(frames).find((f) => f.el.contentWindow === win) || null; }
  function openFrame(name, query) {
    let f = frames[name];
    const src = SRC[name] + (query && Object.keys(query).length ? `?${new URLSearchParams(query)}` : '');
    if (!f) {
      const el = h('iframe', { src, title: name, allow: 'microphone; camera; autoplay; fullscreen; display-capture; clipboard-write' });
      if (name !== 'call' && name !== tab) el.classList.add('hidden');
      f = frames[name] = { el, listeners: new Map(), pending: [] };
      $('#stage').append(el);
    } else if (query) {
      f.listeners = new Map(); f.pending = [];
      f.el.src = src;
    }
    return f;
  }
  function closeFrame(name) {
    const f = frames[name];
    if (!f) return;
    f.el.remove();
    delete frames[name];
    if (name === 'call') { $('.tab.call').classList.add('hidden'); callState.inCall = false; }
    if (tab === name) show('meet');
  }
  function show(name) {
    if (name === 'more') { tab = 'more'; renderMore(); }
    else {
      tab = name;
      openFrame(name);
      const p = $('#stage .page'); if (p) p.remove();
    }
    for (const [n, f] of Object.entries(frames)) f.el.classList.toggle('hidden', n !== tab);
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'call') $('.tab.call').classList.remove('hidden');
    if (tab === 'meet') emit('meet', 'meet:visible', true);
  }
  document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => show(b.dataset.tab)));

  function emit(name, channel, ...args) {
    const f = frames[name];
    if (!f) return;
    const list = f.listeners.get(channel);
    // Seite noch nicht bereit? Dann aufheben, bis sie zuhört (z.B. "Chat öffnen" direkt nach dem Start)
    if (!list || !list.length) { if (channel === 'meet:open' || channel === 'voicechat:invite') f.pending.push([channel, args]); return; }
    for (const fn of list) { try { fn(...args); } catch (e) { console.error(e); } }
  }

  // ================================================================ Signale zwischen Freunden (wie am PC)
  const signalHandlers = {}; // 'mod:typ' -> [fn(from, payload)]
  const onSignal = (type, fn) => (signalHandlers[type] = signalHandlers[type] || []).push(fn);
  const seen = new Set();
  function handleSignal(row) {
    if (!row || seen.has(row.id)) return;
    seen.add(row.id);
    sb.from('signals').delete().eq('id', row.id).then(() => {}, () => {});
    for (const fn of signalHandlers[row.type] || []) { try { fn(row.sender, row.payload || {}); } catch (e) { console.error(e); } }
  }
  async function catchUpSignals() {
    const { data } = await sb.from('signals').select('*').eq('recipient', me.id).gte('created_at', new Date(Date.now() - 60 * 1000).toISOString());
    (data || []).forEach(handleSignal);
  }
  async function sendSignal(to, type, payload = {}) {
    ok(await sb.from('signals').insert({ sender: me.id, recipient: to, type, payload }));
  }

  // ================================================================ Verbindungsbrücke (STUN + TURN)
  let ice = null;
  async function iceServers() {
    if (ice && Date.now() < ice.until) return ice.servers;
    let turn = [];
    try { const { data, error } = await sb.functions.invoke('ice', { body: {} }); if (!error && data && Array.isArray(data.iceServers)) turn = data.iceServers; } catch { /* ohne Brücke */ }
    ice = { servers: [...STUN, ...turn], until: Date.now() + (turn.length ? 3600e3 : 300e3) };
    return ice.servers;
  }
  let turnBytes = 0;
  setInterval(() => {
    if (turnBytes < 1 || !me) return;
    const n = Math.round(turnBytes); turnBytes = 0;
    sb.rpc('turn_add', { p_bytes: n }).then(({ data }) => { if (data && data.blocked) ice = null; }, () => {});
  }, 60e3);

  // ================================================================ Freunde
  let friendCache = null;
  async function friends() {
    if (friendCache && Date.now() - friendCache.at < 20e3) return friendCache.list;
    const list = (ok(await sb.rpc('get_friends')) || []).map((f) => ({ id: f.id, name: f.display_name || f.username, avatar: f.avatar_url, online: f.online }));
    friendCache = { list, at: Date.now() };
    return list;
  }

  // ================================================================ Fragen / Klingeln
  let ringCtx = null, ringTimer = 0;
  function ring(on) {
    clearInterval(ringTimer);
    if (navigator.vibrate) navigator.vibrate(on ? [600, 400, 600, 400, 600, 400, 600, 400, 600] : 0);
    if (!on) return;
    try {
      ringCtx = ringCtx || new AudioContext();
      const beep = () => {
        for (const [f, t] of [[880, 0], [660, 0.22]]) {
          const o = ringCtx.createOscillator(), g = ringCtx.createGain();
          o.frequency.value = f; o.connect(g); g.connect(ringCtx.destination);
          const s = ringCtx.currentTime + t;
          g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.25, s + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.2);
          o.start(s); o.stop(s + 0.22);
        }
      };
      beep(); ringTimer = setInterval(beep, 1600);
    } catch { /* kein Ton möglich */ }
  }
  let dialogDone = null;
  function closeDialog(v) { $('#overlay').classList.add('hidden'); ring(false); if (dialogDone) { const d = dialogDone; dialogDone = null; d(v); } }
  function dialog(nodes, cls = '') {
    if (dialogDone) closeDialog(false);
    const d = $('#dialog'); d.className = `dialog ${cls}`; d.replaceChildren(...nodes);
    $('#overlay').classList.remove('hidden');
    return new Promise((r) => (dialogDone = r));
  }
  $('#overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && !$('#dialog').classList.contains('ring')) closeDialog(false); });

  // Anruf/Einladung: großes Fenster mit Klingeln; im Hintergrund zusätzlich eine Benachrichtigung
  function ask({ title, text, yes = 'Annehmen', no = 'Ablehnen', timeout = 40, icon = '📞', ringing = true }) {
    const p = dialog([
      h('div', { class: 'big' }, icon), h('h2', {}, title), h('p', { class: 'muted' }, text || ''),
      h('div', { class: 'row' }, h('button', { class: 'btn red', onclick: () => closeDialog(false) }, no), h('button', { class: 'btn green', onclick: () => closeDialog(true) }, yes))
    ], 'ring');
    if (ringing) ring(true);
    notifyBg(title, text, { tag: 'ask', requireInteraction: true });
    const t = setTimeout(() => closeDialog(false), timeout * 1000);
    return p.finally(() => { clearTimeout(t); closeBg('ask'); });
  }

  // ================================================================ Benachrichtigungen (wenn Orbit im Hintergrund ist)
  let swReg = null;
  if ('serviceWorker' in navigator && !window.OrbitTestBackend) {
    navigator.serviceWorker.register('sw.js').then((r) => (swReg = r), () => {});
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data || {};
      if (d.conv) { show('meet'); emit('meet', 'meet:open', d.conv); }
    });
  }
  const canNotify = () => 'Notification' in window && Notification.permission === 'granted' && swReg;
  function notifyBg(title, body, opts = {}) {
    if (!document.hidden || !canNotify()) return;
    swReg.showNotification(title, { body: String(body || '').slice(0, 160), icon: 'icon.png', badge: 'icon.png', vibrate: [200, 100, 200], ...opts }).catch(() => {});
  }
  function closeBg(tag) { if (swReg) swReg.getNotifications({ tag }).then((l) => l.forEach((n) => n.close()), () => {}); }

  // ================================================================ "Räume" (Einladung + Verbindungsaufbau) für Sprachchat und Spiele
  const rooms = new Map(); // roomId -> Rahmenname
  function roomHub(mod, { frame, title, label, yes, no, timeout, openGuest }) {
    handlers[`${mod}:room-register`] = (_f, roomId) => { rooms.set(String(roomId), _f); };
    handlers[`${mod}:room-invite`] = async (_f, roomId, ids, info = {}) => {
      for (const id of ids || []) await sendSignal(id, `${mod}:invite`, { roomId, fromName: me.displayName || me.username, ...info }).catch(() => {});
    };
    onSignal(`${mod}:invite`, async (from, p) => {
      const yesNo = await ask({ title: title ? title(p) : `${p.fromName || 'Ein Freund'} lädt dich ein`, text: label(p), yes: yes || 'Mitmachen', no: no || 'Nein', timeout: timeout || 45, icon: mod === 'voicechat' ? '📞' : '🎲' });
      if (yesNo) openGuest({ roomId: p.roomId, host: from, hostName: p.fromName || '', ...p });
      else sendSignal(from, `${mod}:decline`, { roomId: p.roomId }).catch(() => {});
    });
    const route = (type) => (from, p) => { const f = p && rooms.get(p.roomId); if (f) emit(f, `${mod}:room`, type, from, p); };
    onSignal(`${mod}:rtc`, route('rtc'));
    onSignal(`${mod}:decline`, route('decline'));
    return frame;
  }

  // ================================================================ Aufrufe der Seiten (am PC: Hauptteil der Module)
  const handlers = {}; // 'mod:name' -> fn(frameName, ...args)
  const PC_ONLY = (what) => () => { throw new Error(`${what} geht nur in Orbit am PC.`); };

  // ---- Treffpunkt
  const callState = { inCall: false };
  let meetView = { conv: null, open: false };
  handlers['meet:session'] = async () => { const s = (await sb.auth.getSession()).data.session; return s ? { access_token: s.access_token } : null; };
  handlers['meet:active'] = (_f, conv) => { meetView.conv = conv; };
  handlers['meet:view'] = (_f, open) => { meetView.open = Boolean(open); };
  handlers['meet:call'] = (_f, ids) => {
    if (frames.call && callState.inCall) { emit('call', 'voicechat:invite', ids); show('call'); return 'invited'; }
    openCall({ dial: ids.join(',') });
    return 'started';
  };
  handlers['meet:inCall'] = () => callState.inCall;
  handlers['meet:screen'] = PC_ONLY('Bildschirm zeigen');
  handlers['meet:watch'] = PC_ONLY('Zusammen schauen');
  handlers['meet:capture'] = PC_ONLY('Screenshot');
  handlers['meet:pickFiles'] = () => new Promise((resolve) => {
    const inp = h('input', { type: 'file', multiple: true, class: 'hidden' });
    document.body.append(inp);
    inp.onchange = async () => {
      const out = [];
      for (const f of [...inp.files].slice(0, 10)) {
        if (f.size > 50 * 1024 * 1024) out.push({ name: f.name, error: 'größer als 50 MB' });
        else out.push({ name: f.name, size: f.size, data: await f.arrayBuffer() });
      }
      inp.remove(); resolve(out);
    };
    inp.addEventListener('cancel', () => { inp.remove(); resolve([]); });
    inp.click();
  });
  handlers['meet:saveFile'] = async (_f, url, name) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Datei ist nicht mehr da.');
    const a = h('a', { href: URL.createObjectURL(await res.blob()), download: name || 'Datei' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    return String(name || 'Datei');
  };
  handlers['meet:openExternal'] = (_f, url) => { if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); };
  handlers['meet:askJoin'] = (_f, to) => sendSignal(to, 'meet:join', {});
  onSignal('meet:join', (from) => { if (callState.inCall) handlers['meet:call'](null, [from]); });

  // ---- Sprachchat
  function openCall(query) {
    openFrame('call', query);
    $('.tab.call').classList.remove('hidden');
    show('call');
  }
  handlers['voicechat:inCall'] = (_f, on) => { callState.inCall = Boolean(on); };
  handlers['voicechat:busy'] = () => callState.inCall;
  handlers['voicechat:sources'] = () => [];
  handlers['voicechat:grow'] = () => {};
  handlers['voicechat:settings'] = () => {};
  roomHub('voicechat', {
    title: (p) => `${p.fromName || 'Ein Freund'} ruft an`,
    label: (p) => (p.count > 1 ? `Sprachchat mit ${p.count} Leuten` : 'Sprachchat'),
    yes: 'Annehmen', no: 'Ablehnen', timeout: 40,
    openGuest: (p) => openCall({ roomId: p.roomId, host: p.host, hostName: p.hostName })
  });

  // ---- Spiele
  const GAME_NAMES = { poker: 'Poker', blackjack: 'Blackjack', orbit10: 'Orbit 10', connect4: 'Vier gewinnt', ships: 'Schiffe versenken', kniffel: 'Kniffel', memory: 'Memory', draw: 'Montagsmaler', words: 'Wort-Duell', reaction: 'Reaktions-Duell' };
  roomHub('games', {
    label: (p) => `${GAME_NAMES[p.game] || 'Spiel'} spielen`,
    openGuest: (p) => { openFrame('games', { roomId: p.roomId, host: p.host, hostName: p.hostName, game: p.game }); show('games'); }
  });
  handlers['games:score'] = async (_f, game, score) => {
    const s = Math.max(0, Math.floor(Number(score) || 0));
    if (!/^[a-z0-9]{2,20}$/.test(game) || !s) return;
    ok(await sb.from('game_scores').insert({ user_id: me.id, game, score: s }));
  };
  handlers['games:result'] = async (_f, game, won, count) => {
    if (!GAME_NAMES[game]) return;
    ok(await sb.from('game_results').insert({ user_id: me.id, game, won: Boolean(won), players: Math.max(1, Math.min(8, Number(count) || 1)) }));
  };
  handlers['games:stats'] = async () => {
    const data = ok(await sb.from('game_results').select('user_id, game, won, profile:profiles!game_results_user_id_fkey(display_name, username)').order('created_at', { ascending: false }).limit(3000));
    const out = {};
    for (const r of data) {
      const g = (out[r.game] = out[r.game] || {});
      const u = (g[r.user_id] = g[r.user_id] || { name: r.profile ? r.profile.display_name || r.profile.username : '?', me: r.user_id === me.id, played: 0, won: 0 });
      u.played++; if (r.won) u.won++;
    }
    return Object.fromEntries(Object.entries(out).map(([g, users]) => [g, { name: GAME_NAMES[g] || g, rows: Object.values(users).sort((a, b) => b.won - a.won || b.played - a.played) }]));
  };
  handlers['games:top'] = async (_f, game) => {
    const data = ok(await sb.from('game_scores').select('user_id, score, created_at, profile:profiles!game_scores_user_id_fkey(display_name, username)').eq('game', game).order('score', { ascending: false }).limit(200));
    const best = new Map();
    for (const r of data) if (!best.has(r.user_id)) best.set(r.user_id, r);
    return [...best.values()].slice(0, 10).map((r) => ({ name: r.profile ? r.profile.display_name || r.profile.username : '?', score: r.score, me: r.user_id === me.id }));
  };

  // ---- Rezepte (die Rezepte-Seite holt sich nur den Zugangsschlüssel)
  handlers['recipes:session'] = handlers['meet:session'];

  // ================================================================ Problem melden
  async function feedback(ctx = {}) {
    const text = h('textarea', { placeholder: 'Was ist passiert oder was wünschst du dir?' });
    const kind = h('select', {}, h('option', { value: 'bug' }, '🐞 Problem'), h('option', { value: 'idea' }, '💡 Idee'));
    const send = h('button', { class: 'btn' }, 'Senden');
    send.onclick = async () => {
      if (!text.value.trim()) return;
      try {
        ok(await sb.from('feedback').insert({ kind: kind.value, message: text.value.trim().slice(0, 4000), context: { ...ctx, device: 'Handy (Web-App)', app: VERSION, ua: navigator.userAgent.slice(0, 200), screen: `${innerWidth}x${innerHeight}` } }));
        closeDialog(true); toast('Danke! Ist angekommen.');
      } catch (e) { toast(`Senden fehlgeschlagen: ${e.message}`, true); }
    };
    dialog([h('h2', {}, 'Problem melden oder Idee'), kind, text, h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => closeDialog(false) }, 'Abbrechen'), send)]);
  }

  // ================================================================ Brücke für die Seiten
  const AUDIO = { input: '', output: '', mode: 'vad', threshold: 18, pttKey: { vk: 0, label: '' }, pttRelease: 250, noise: true, echo: true, agc: true, outputVolume: 100, sounds: true };
  window.OrbitHost = {
    bridge(mod, win) {
      const name = () => { const f = frameOf(win); return f ? Object.keys(frames).find((k) => frames[k] === f) : null; };
      { const f = frameOf(win); if (f) f.listeners = new Map(); }   // neue Seite im Rahmen: alte Zuhörer weg
      const params = Object.fromEntries(new URLSearchParams(win.location.search));
      return {
        send: (to, type, payload) => sendSignal(to, `${mod}:${type}`, payload),
        config: async () => ({ iceServers: await iceServers() }),
        friends,
        me: async () => me,
        feedback: async (ctx) => feedback(ctx),
        groups: async () => [],
        invoke: async (channel, ...args) => {
          const fn = handlers[channel];
          if (!fn) throw new Error('Das geht auf dem Handy (noch) nicht.');
          return fn(name(), ...args);
        },
        on: (channel, fn) => {
          const f = frameOf(win); if (!f) return;
          if (!f.listeners.has(channel)) f.listeners.set(channel, []);
          f.listeners.get(channel).push(fn);
          const due = f.pending.filter(([c]) => c === channel);
          f.pending = f.pending.filter(([c]) => c !== channel);
          for (const [, a] of due) setTimeout(() => { try { fn(...a); } catch (e) { console.error(e); } }, 0);
        },
        params,
        audio: async () => AUDIO,
        audioSet: async () => AUDIO,
        onAudio() {}, onPtt() {}, voiceUse() {},
        turnUsed: (n) => { n = Number(n); if (Number.isFinite(n) && n > 0 && n < 5e9) turnBytes += n; },
        web: true
      };
    },
    close(win) { const f = frameOf(win); const n = f && Object.keys(frames).find((k) => frames[k] === f); if (n) closeFrame(n); },
    token: async () => { const s = (await sb.auth.getSession()).data.session; return s ? s.access_token : null; },
    toast
  };

  // ================================================================ Neue Nachrichten: Hinweis + Zähler
  const convInfo = new Map(), names = new Map();
  async function refreshChats() {
    try {
      const list = ok(await sb.rpc('chat_list')) || [];
      let unread = 0;
      for (const c of list) {
        for (const m of c.members || []) names.set(m.id, m.name);
        const others = (c.members || []).filter((m) => m.id !== me.id);
        convInfo.set(c.id, { kind: c.kind, muted: c.muted, name: c.kind === 'group' ? c.name : (others[0] ? others[0].name : 'Chat') });
        if (!c.muted) unread += c.unread || 0;
      }
      const b = $('#badge');
      b.textContent = unread > 99 ? '99+' : String(unread);
      b.classList.toggle('hidden', !unread);
    } catch { /* später nochmal */ }
  }
  let bannerT = 0;
  async function onMessage(m) {
    if (m.user_id === me.id || m.kind === 'system') return setTimeout(refreshChats, 800);
    if (!convInfo.has(m.conversation_id) || !names.has(m.user_id)) await refreshChats();
    else setTimeout(refreshChats, 800);
    const c = convInfo.get(m.conversation_id) || { name: 'Treffpunkt' };
    if (c.muted) return;
    const looking = !document.hidden && tab === 'meet' && meetView.open && String(meetView.conv) === String(m.conversation_id);
    if (looking) return;
    const who = names.get(m.user_id) || 'Jemand';
    const text = m.kind === 'image' ? '📷 hat ein Bild geschickt' : m.kind === 'file' ? `📎 ${(m.file && m.file.name) || 'Datei'}` : m.body;
    const title = c.kind === 'group' ? `${who} in ${c.name}` : who;
    if (document.hidden) { notifyBg(title, text, { tag: `conv-${m.conversation_id}`, data: { conv: m.conversation_id } }); return; }
    const bn = $('#banner');
    bn.replaceChildren(h('div', { class: 'bt' }, h('div', { class: 'bn' }, `💬 ${title}`), h('div', { class: 'bb' }, String(text || '').slice(0, 120))));
    bn.classList.remove('hidden');
    bn.onclick = () => { bn.classList.add('hidden'); show('meet'); emit('meet', 'meet:open', m.conversation_id); };
    if (navigator.vibrate) navigator.vibrate(60);
    clearTimeout(bannerT); bannerT = setTimeout(() => bn.classList.add('hidden'), 5000);
  }

  // ================================================================ "Mehr"
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  function renderMore() {
    const old = $('#stage .page'); if (old) old.remove();
    const page = h('div', { class: 'page' });
    const notif = 'Notification' in window ? Notification.permission : 'unsupported';
    page.append(
      h('h1', {}, 'Mehr'),
      h('div', { class: 'me' }, me.avatarUrl ? h('img', { src: me.avatarUrl, alt: '' }) : h('div', { class: 'av' }, (me.displayName || '?')[0]), h('div', {}, h('b', {}, me.displayName || me.username), h('div', { class: 'small muted' }, `@${me.username}`))),
      h('div', { class: 'list' },
        installEvt ? h('button', { class: 'item', onclick: async () => { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; renderMore(); } }, h('span', { class: 'ii' }, '📲'), h('span', { class: 'it' }, 'Als App installieren', h('div', { class: 'is' }, 'Orbit bekommt ein eigenes Symbol auf dem Startbildschirm.'))) : null,
        notif === 'unsupported' ? null : h('button', { class: 'item', onclick: async () => { await Notification.requestPermission().catch(() => {}); renderMore(); } },
          h('span', { class: 'ii' }, notif === 'granted' ? '🔔' : '🔕'),
          h('span', { class: 'it' }, notif === 'granted' ? 'Benachrichtigungen sind an' : 'Benachrichtigungen erlauben',
            h('div', { class: 'is' }, notif === 'denied' ? 'Blockiert – in den Chrome-Einstellungen für diese Seite erlauben.' : 'Für neue Nachrichten und Anrufe, solange Orbit im Hintergrund offen ist.'))),
        h('button', { class: 'item', onclick: () => feedback({ where: 'Mehr' }) }, h('span', { class: 'ii' }, '🐞'), h('span', { class: 'it' }, 'Problem melden oder Idee')),
        h('button', { class: 'item', onclick: async () => { await sb.auth.signOut(); location.reload(); } }, h('span', { class: 'ii' }, '🚪'), h('span', { class: 'it' }, 'Abmelden'))
      ),
      h('div', { class: 'info' },
        h('b', {}, 'Gut zu wissen'), h('br'),
        'Anrufe und Nachrichten kommen an, solange Orbit offen ist oder gerade im Hintergrund läuft. Wenn das Handy Orbit nach einer Weile schlafen legt, siehst du neue Nachrichten beim nächsten Öffnen. ',
        'Bildschirm zeigen, Zusammen schauen und die Addon-Werkstatt gibt es nur am PC.', h('br'), h('br'),
        `Orbit Web-App ${VERSION}`)
    );
    $('#stage').append(page);
  }

  // ================================================================ Start
  function meFrom(user) {
    const meta = user.user_metadata || {};
    return {
      id: user.id,
      username: String(meta.name || meta.full_name || '').replace(/#0$/, '').toLowerCase(),
      displayName: (meta.custom_claims && meta.custom_claims.global_name) || meta.full_name || meta.name,
      avatarUrl: meta.avatar_url || null
    };
  }
  async function start() {
    session = (await sb.auth.getSession()).data.session;
    if (!session) {
      $('#login').classList.remove('hidden');
      $('#loginBtn').onclick = () => {
        $('#loginMsg').textContent = 'Einen Moment …';
        sb.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: location.href.split('#')[0].split('?')[0] } }).catch((e) => ($('#loginMsg').textContent = e.message));
      };
      return;
    }
    me = meFrom(session.user);
    const prof = await sb.from('profiles').select('id').eq('id', me.id).maybeSingle();
    if (!prof.data) {
      $('#login').classList.remove('hidden');
      $('#loginBtn').classList.add('hidden');
      $('#loginMsg').textContent = 'Bitte melde dich einmal in Orbit am PC an – danach klappt es auch hier.';
      return;
    }
    sb.realtime.setAuth(session.access_token);
    sb.auth.onAuthStateChange((_e, s) => { if (s) { session = s; sb.realtime.setAuth(s.access_token); } });
    $('#app').classList.remove('hidden');
    show('meet');

    sb.channel(`signals-${me.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'signals', filter: `recipient=eq.${me.id}` }, (m) => handleSignal(m.new))
      .subscribe();
    sb.channel('app-chat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, (p) => onMessage(p.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members' }, () => setTimeout(refreshChats, 500))
      .subscribe();
    catchUpSignals().catch(() => {});
    refreshChats();
    setInterval(refreshChats, 30e3);
    // online zeigen, solange die App sichtbar ist
    const beat = () => { if (!document.hidden) sb.rpc('touch').then(() => {}, () => {}); };
    beat(); setInterval(beat, 45e3);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      beat(); refreshChats(); catchUpSignals().catch(() => {});
      closeBg('ask');
    });
    // Android-Zurück-Taste: erst Dialog schließen, sonst Rahmen fragen
    history.pushState({ orbit: 1 }, '');
    window.addEventListener('popstate', () => {
      history.pushState({ orbit: 1 }, '');
      if (!$('#overlay').classList.contains('hidden') && !$('#dialog').classList.contains('ring')) return closeDialog(false);
      emit(tab, 'web:back');
    });
    // Benachrichtigung angetippt, während die App zu war
    const q = new URLSearchParams(location.search);
    if (q.get('conv')) emit('meet', 'meet:open', Number(q.get('conv')));
  }
  if (window.OrbitTestBackend) window.__orbitTest = { handleSignal, ask, show };
  start().catch((e) => { $('#login').classList.remove('hidden'); $('#loginMsg').textContent = `Fehler: ${e.message}`; });
})();
