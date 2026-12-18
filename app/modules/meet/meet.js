// Treffpunkt: Gesprächsliste, Chat mit Bildern/Dateien, Gruppen, Anruf/Bildschirm/Schauen über die anderen Module.
const $ = (s) => document.querySelector(s);
const SB_URL = 'https://fmfmhxrmrbkzuyozinws.supabase.co';
const SB_KEY = 'sb_publishable_unHzLkq8Fs2KdJKIqFooeQ_6DLRRA9P';
const BUCKET = 'chat-files';
const PAGE = 60;

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;   // über CSSOM, damit es mit der Sicherheitsrichtlinie klappt
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const clean = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const inv = (name, ...a) => window.orbit.invoke(`meet:${name}`, ...a);
let toastT = 0;
function toast(t, err = false) { const x = $('#toast'); x.textContent = t; x.className = `toast${err ? ' err' : ''}`; clearTimeout(toastT); toastT = setTimeout(() => x.classList.add('hidden'), err ? 6000 : 3000); }

// ---------------------------------------------------------------- Verbindung (Anmeldung kommt von Orbit)
let tok = null, tokAt = 0;
async function token() {
  if (tok && Date.now() - tokAt < 4 * 60 * 1000) return tok;
  const s = await inv('session');
  tok = s ? s.access_token : null; tokAt = Date.now();
  return tok;
}
const sb = window.supabase.createClient(SB_URL, SB_KEY, { accessToken: token });
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

let me = null;
let friends = [];         // { id, name, avatar, online }
let convList = [];        // aus chat_list
let current = null;       // aktuelles Gespräch (Eintrag aus convList)
let msgs = [];            // Nachrichten des aktuellen Gesprächs (aufsteigend)
let hasOlder = false;
const urlCache = new Map();

// ---------------------------------------------------------------- Start
async function start() {
  const u = await window.orbit.me();
  if (!u) { $('#emptyChat').querySelector('p').textContent = 'Bitte zuerst in Orbit anmelden.'; return; }
  me = { id: u.id, name: u.displayName || u.username };
  const t = await token();
  if (t) sb.realtime.setAuth(t);
  setInterval(async () => { const n = await token().catch(() => null); if (n) sb.realtime.setAuth(n); }, 5 * 60 * 1000);
  await loadFriends();
  await loadList();
  sb.channel('meet-ui')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, (p) => onInsert(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_messages' }, (p) => onUpdate(p.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_members' }, () => loadListSoon())
    .subscribe();
  setInterval(loadFriends, 30000);
  const first = window.orbit.params && window.orbit.params.conv;
  if (first) openConv(Number(first));
}
const reportActive = () => inv('active', current ? current.id : null, document.hasFocus()).catch(() => {});
window.orbit.on('meet:open', (id) => openConv(Number(id)));
window.addEventListener('focus', () => { reportActive(); if (current) markRead(); });
window.addEventListener('blur', reportActive);

async function loadFriends() {
  try {
    const f = await window.orbit.friends();
    friends = f.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, online: x.online }));
    renderList();
  } catch { /* nächstes Mal */ }
}

let listT = 0;
const loadListSoon = () => { clearTimeout(listT); listT = setTimeout(loadList, 400); };
async function loadList() {
  try { convList = ok(await sb.rpc('chat_list')) || []; } catch (e) { toast(clean(e), true); }
  if (current) { const c = convList.find((x) => x.id === current.id); if (c) { current = c; renderHead(); } }
  renderList();
}

// ---------------------------------------------------------------- Liste links
const others = (c) => (c.members || []).filter((m) => m.id !== me.id);
const convName = (c) => (c.kind === 'group' ? c.name : (others(c)[0] || {}).name || 'Chat');
const friendOf = (id) => friends.find((f) => f.id === id);
function avatar(person, size) {
  const a = h('div', { class: 'av' });
  if (person && person.avatar) a.append(h('img', { src: person.avatar, alt: '' }));
  else a.textContent = ((person && person.name) || '?').slice(0, 1).toUpperCase();
  const f = person && friendOf(person.id);
  if (f && f.online) a.append(h('span', { class: 'dot' }));
  if (size) { a.style.width = a.style.height = `${size}px`; }
  return a;
}
function convAvatar(c) {
  if (c.kind === 'group') return h('div', { class: 'av group' }, c.icon || '👥');
  return avatar(others(c)[0]);
}
const shortTime = (iso) => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'gestern';
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
};

function renderList() {
  if (!me) return;
  const q = $('#search').value.trim().toLowerCase();
  const box = $('#list');
  const rows = [];
  const directWith = new Set(convList.filter((c) => c.kind === 'direct').map((c) => (others(c)[0] || {}).id));
  const convs = convList.filter((c) => !q || convName(c).toLowerCase().includes(q));
  if (convs.length) rows.push(h('div', { class: 'cap' }, 'Gespräche'));
  for (const c of convs) {
    const last = c.last ? `${c.last.user_id === me.id ? 'Du: ' : (c.kind === 'group' && c.last.kind !== 'system' ? `${((c.members || []).find((m) => m.id === c.last.user_id) || {}).name || ''}: ` : '')}${c.last.kind === 'system' ? `${((c.members || []).find((m) => m.id === c.last.user_id) || {}).name || 'Jemand'} ${c.last.body}` : c.last.body}` : 'Noch keine Nachrichten';
    rows.push(h('div', { class: `row${current && current.id === c.id ? ' on' : ''}${c.unread ? ' unread' : ''}`, onclick: () => openConv(c.id) },
      convAvatar(c),
      h('div', { class: 'rtext' }, h('div', { class: 'rname' }, convName(c), c.muted ? ' 🔕' : ''), h('div', { class: 'rlast' }, last)),
      h('div', { class: 'rmeta' }, c.last ? shortTime(c.last.at) : '', c.unread ? h('span', { class: 'badge' }, c.unread > 99 ? '99+' : c.unread) : null)));
  }
  const rest = friends.filter((f) => !directWith.has(f.id) && (!q || f.name.toLowerCase().includes(q)))
    .sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
  if (rest.length) rows.push(h('div', { class: 'cap' }, 'Freunde'));
  for (const f of rest) {
    rows.push(h('div', { class: 'row', onclick: () => openDirect(f.id) }, avatar(f),
      h('div', { class: 'rtext' }, h('div', { class: 'rname' }, f.name), h('div', { class: 'rlast' }, f.online ? 'online – Chat beginnen' : 'offline'))));
  }
  if (!rows.length) rows.push(h('p', { class: 'muted', style: 'padding: 10px' }, friends.length ? 'Nichts gefunden.' : 'Füge zuerst in Orbit unter „Freunde“ jemanden hinzu.'));
  box.replaceChildren(...rows);
}
$('#search').addEventListener('input', renderList);

async function openDirect(friendId) {
  try { const id = ok(await sb.rpc('chat_direct', { p_other: friendId })); await loadList(); openConv(id); } catch (e) { toast(clean(e), true); }
}

// ---------------------------------------------------------------- Gespräch öffnen
async function openConv(id) {
  let c = convList.find((x) => x.id === id);
  if (!c) { await loadList(); c = convList.find((x) => x.id === id); }
  if (!c) { toast('Dieses Gespräch gibt es nicht mehr.', true); return; }
  current = c;
  ['#emptyChat'].forEach((s) => $(s).classList.add('hidden'));
  ['#chatHead', '#msgs', '#composer'].forEach((s) => $(s).classList.remove('hidden'));
  renderHead();
  renderList();
  $('#msgs').replaceChildren(h('p', { class: 'muted', style: 'margin:auto' }, 'Lädt …'));
  try {
    const rows = ok(await sb.from('chat_messages').select('*').eq('conversation_id', id).order('id', { ascending: false }).limit(PAGE));
    msgs = rows.reverse();
    hasOlder = rows.length === PAGE;
  } catch (e) { toast(clean(e), true); msgs = []; }
  renderMsgs(true);
  markRead();
  reportActive();
  $('#text').focus();
}

function renderHead() {
  const c = current;
  const sub = c.kind === 'group'
    ? (c.members || []).map((m) => (m.id === me.id ? 'du' : m.name)).join(', ')
    : (friendOf((others(c)[0] || {}).id) || {}).online ? 'online' : 'offline';
  $('#who').replaceChildren(convAvatar(c), h('div', { style: 'min-width:0' }, h('div', { class: 'wname' }, convName(c)), h('div', { class: 'wsub' }, sub)));
  $('#btnScreen').title = c.kind === 'group' ? 'Bildschirm zeigen (an eine Person aus der Gruppe)' : 'Bildschirm zeigen';
}

async function markRead() {
  if (!current || !document.hasFocus()) return;
  const c = convList.find((x) => x.id === current.id);
  if (c && c.unread) { c.unread = 0; renderList(); }
  try { await sb.rpc('chat_read', { p_conv: current.id }); } catch { /* egal */ }
}

// ---------------------------------------------------------------- Nachrichten anzeigen
const nameOfUser = (id) => (id === me.id ? me.name : ((current.members || []).find((m) => m.id === id) || friendOf(id) || {}).name || 'Jemand');
const personOf = (id) => (current.members || []).find((m) => m.id === id) || friendOf(id) || { id, name: nameOfUser(id) };
const dayLabel = (d) => {
  const now = new Date(); const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Heute';
  if (d.toDateString() === y.toDateString()) return 'Gestern';
  return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
};
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function linkify(text) {
  const frag = document.createDocumentFragment();
  const re = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    const url = m[1];
    frag.append(h('a', { href: '#', onclick: (e) => { e.preventDefault(); inv('openExternal', url); } }, url));
    last = m.index + url.length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

async function signed(path) {
  const c = urlCache.get(path);
  if (c && c.until > Date.now()) return c.url;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) throw new Error(error.message);
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

function renderMsg(m, prev) {
  const time = new Date(m.created_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (m.kind === 'system') {
    const who = nameOfUser(m.user_id);
    const row = h('div', { class: 'sys' }, `${m.meta && m.meta.call ? '📞' : m.meta && m.meta.watch ? '🎬' : 'ℹ️'} ${m.user_id === me.id ? 'Du' : who} ${m.body} · ${time}`);
    // Anruf läuft (weniger als 2 Std. alt): andere können beitreten
    if (m.meta && m.meta.call && m.user_id !== me.id && Date.now() - new Date(m.created_at) < 2 * 3600 * 1000) {
      row.append(h('button', { class: 'btn small', onclick: async () => { try { await inv('askJoin', m.user_id); toast(`${who} wird gefragt … gleich klingelt es.`); } catch (e) { toast(clean(e), true); } } }, 'Beitreten'));
    }
    return row;
  }
  const mine = m.user_id === me.id;
  const grouped = prev && prev.kind !== 'system' && prev.user_id === m.user_id && new Date(m.created_at) - new Date(prev.created_at) < 5 * 60 * 1000;
  let bubble;
  if (m.deleted) bubble = h('div', { class: 'bubble deleted' }, 'Nachricht gelöscht');
  else if (m.kind === 'image' && m.file) {
    if (m.file.expired) bubble = h('div', { class: 'bubble deleted' }, '🖼️ Bild abgelaufen (älter als 30 Tage)');
    else {
      const img = h('img', { alt: m.file.name || 'Bild', width: m.file.w ? Math.min(320, m.file.w) : null });
      signed(m.file.path).then((u) => { img.src = u; }).catch(() => { img.alt = 'Bild nicht verfügbar'; });
      img.onclick = () => openViewer(m);
      bubble = h('div', { class: 'bubble img' }, img);
      if (m.body) bubble.append(h('div', { style: 'padding:6px 8px 2px' }, linkify(m.body)));
    }
  } else if (m.kind === 'file' && m.file) {
    bubble = h('div', { class: 'bubble file' }, h('span', { class: 'fi' }, '📄'),
      h('div', {}, h('div', { class: 'fn' }, m.file.name), h('div', { class: 'fs' }, m.file.expired ? 'abgelaufen (älter als 30 Tage)' : fmtSize(m.file.size || 0))),
      m.file.expired ? null : h('button', { class: 'btn ghost small', onclick: () => download(m) }, '⬇ Speichern'));
  } else bubble = h('div', { class: 'bubble' }, linkify(m.body));
  bubble.append(h('span', { class: 'time' }, time, m.edited_at ? ' · bearbeitet' : ''));
  const tools = h('div', { class: 'mtools' });
  if (mine && !m.deleted) tools.append(h('button', { title: 'Löschen', onclick: () => removeMsg(m) }, '🗑'));
  if (!m.deleted && m.kind === 'text') tools.append(h('button', { title: 'Kopieren', onclick: () => { navigator.clipboard.writeText(m.body); toast('Kopiert.'); } }, '📋'));
  const p = personOf(m.user_id);
  return h('div', { class: `m${mine ? ' mine' : ''}${grouped ? '' : ' first'}`, 'data-id': m.id },
    grouped ? h('div', { class: 'spacer' }) : avatar(p),
    h('div', { class: 'bwrap' }, !grouped && !mine && current.kind === 'group' ? h('div', { class: 'mhead' }, p.name) : null, bubble),
    tools);
}

function renderMsgs(toBottom) {
  const box = $('#msgs');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const prevH = box.scrollHeight;
  const out = [];
  if (hasOlder) out.push(h('button', { class: 'btn ghost small older', onclick: loadOlder }, 'Ältere Nachrichten laden'));
  if (!msgs.length) out.push(h('p', { class: 'muted', style: 'margin:auto;text-align:center' }, current.kind === 'group' ? 'Noch keine Nachrichten in dieser Gruppe.' : `Schreib ${convName(current)} die erste Nachricht 👋`));
  let lastDay = '';
  msgs.forEach((m, i) => {
    const d = new Date(m.created_at);
    if (d.toDateString() !== lastDay) { lastDay = d.toDateString(); out.push(h('div', { class: 'day' }, dayLabel(d))); }
    out.push(renderMsg(m, i ? msgs[i - 1] : null));
  });
  box.replaceChildren(...out);
  if (toBottom === 'keep') box.scrollTop = box.scrollHeight - prevH;
  else if (toBottom || atBottom) { box.scrollTop = box.scrollHeight; setTimeout(() => { box.scrollTop = box.scrollHeight; }, 250); }
}

async function loadOlder() {
  if (!msgs.length) return;
  try {
    const rows = ok(await sb.from('chat_messages').select('*').eq('conversation_id', current.id).lt('id', msgs[0].id).order('id', { ascending: false }).limit(PAGE));
    hasOlder = rows.length === PAGE;
    msgs = rows.reverse().concat(msgs);
    renderMsgs('keep');
  } catch (e) { toast(clean(e), true); }
}

function onInsert(m) {
  if (current && m.conversation_id === current.id && !msgs.some((x) => x.id === m.id)) {
    msgs.push(m);
    renderMsgs(m.user_id === me.id);
    if (document.hasFocus()) markRead();
  }
  loadListSoon();
}
function onUpdate(m) {
  if (!current || m.conversation_id !== current.id) return;
  const i = msgs.findIndex((x) => x.id === m.id);
  if (i >= 0) { msgs[i] = m; renderMsgs(false); }
  loadListSoon();
}

// ---------------------------------------------------------------- Schreiben
const ta = $('#text');
const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; };
ta.addEventListener('input', grow);
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); } });
$('#btnSend').onclick = sendText;

async function sendText() {
  const body = ta.value.trim();
  if (!body || !current) return;
  ta.value = ''; grow();
  try { const row = ok(await sb.from('chat_messages').insert({ conversation_id: current.id, body }).select().single()); onInsert(row); }
  catch (e) { ta.value = body; toast(`Nicht gesendet: ${clean(e)}`, true); }
}

async function system(body, meta) {
  try { const row = ok(await sb.from('chat_messages').insert({ conversation_id: current.id, kind: 'system', body, meta }).select().single()); onInsert(row); } catch { /* egal */ }
}

// ---------------------------------------------------------------- Dateien und Bilder
const safeName = (n) => String(n || 'datei').replace(/[^\w.\-]+/g, '_').slice(-80) || 'datei';
async function imageSize(blob) {
  try { const b = await createImageBitmap(blob); const r = { w: b.width, h: b.height }; b.close(); return r; } catch { return {}; }
}
async function uploadAndSend(name, blob, type) {
  if (!current) return;
  if (blob.size > 50 * 1024 * 1024) { toast(`${name} ist größer als 50 MB.`, true); return; }
  const conv = current.id;
  const isImg = /^image\/(png|jpe?g|gif|webp)$/i.test(type || blob.type || '');
  const path = `${conv}/${crypto.randomUUID()}/${safeName(name)}`;
  toast(`${name} wird hochgeladen …`);
  try {
    ok(await sb.storage.from(BUCKET).upload(path, blob, { contentType: type || blob.type || 'application/octet-stream' }));
    const file = { path, name: String(name).slice(0, 120), size: blob.size, mime: type || blob.type || '' };
    if (isImg) Object.assign(file, await imageSize(blob));
    const row = ok(await sb.from('chat_messages').insert({ conversation_id: conv, kind: isImg ? 'image' : 'file', file }).select().single());
    onInsert(row);
    toast(isImg ? 'Bild geschickt.' : 'Datei geschickt.');
  } catch (e) { toast(`Hochladen fehlgeschlagen: ${clean(e)}`, true); }
}

$('#btnAttach').onclick = (e) => { e.stopPropagation(); $('#attachMenu').classList.toggle('hidden'); };
document.addEventListener('click', () => $('#attachMenu').classList.add('hidden'));
$('#mShot').onclick = async () => {
  $('#attachMenu').classList.add('hidden');
  try {
    const png = await inv('capture');
    if (!png) return;
    await uploadAndSend(`Screenshot ${new Date().toLocaleString('de-DE').replace(/[:,]/g, '-')}.png`, new Blob([png], { type: 'image/png' }), 'image/png');
  } catch (e) { toast(clean(e), true); }
};
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip' };
$('#mFile').onclick = async () => {
  $('#attachMenu').classList.add('hidden');
  try {
    const files = await inv('pickFiles');
    for (const f of files) {
      if (f.error) { toast(`${f.name}: ${f.error}`, true); continue; }
      const type = MIME[(f.name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
      await uploadAndSend(f.name, new Blob([f.data], { type }), type);
    }
  } catch (e) { toast(clean(e), true); }
};
// Einfügen (Strg+V) von Bildern
ta.addEventListener('paste', (e) => {
  const items = [...(e.clipboardData && e.clipboardData.items || [])].filter((i) => i.kind === 'file');
  if (!items.length) return;
  e.preventDefault();
  for (const it of items) { const f = it.getAsFile(); if (f) uploadAndSend(f.name && f.name !== 'image.png' ? f.name : `Bild ${new Date().toLocaleTimeString('de-DE').replace(/:/g, '-')}.png`, f, f.type); }
});
// Ziehen und Ablegen
let dragN = 0;
const chat = $('#chat');
chat.addEventListener('dragenter', (e) => { if (!current || !e.dataTransfer.types.includes('Files')) return; dragN++; $('#drop').classList.remove('hidden'); });
chat.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; $('#drop').classList.add('hidden'); } });
chat.addEventListener('dragover', (e) => { if (current) e.preventDefault(); });
chat.addEventListener('drop', async (e) => {
  e.preventDefault(); dragN = 0; $('#drop').classList.add('hidden');
  for (const f of [...e.dataTransfer.files].slice(0, 10)) await uploadAndSend(f.name, f, f.type);
});

async function download(m) {
  try { const url = await signed(m.file.path); const p = await inv('saveFile', url, m.file.name); toast(`Gespeichert in Downloads: ${p.split(/[\\/]/).pop()}`); }
  catch (e) { toast(clean(e), true); }
}
let viewing = null;
async function openViewer(m) {
  viewing = m;
  $('#viewerImg').src = await signed(m.file.path).catch(() => '');
  $('#viewer').classList.remove('hidden');
}
$('#viewerClose').onclick = () => $('#viewer').classList.add('hidden');
$('#viewer').addEventListener('click', (e) => { if (e.target.id === 'viewer') $('#viewer').classList.add('hidden'); });
$('#viewerSave').onclick = () => viewing && download(viewing);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#viewer').classList.add('hidden'); closeDialog(); } });

async function removeMsg(m) {
  try { ok(await sb.from('chat_messages').update({ deleted: true, body: '' }).eq('id', m.id)); m.deleted = true; m.body = ''; renderMsgs(false); }
  catch (e) { toast(clean(e), true); }
}

// ---------------------------------------------------------------- Anrufen, Zeigen, Schauen
const memberIds = () => others(current).map((m) => m.id);
$('#btnCall').onclick = async () => {
  const ids = memberIds();
  if (!ids.length) return;
  try {
    const r = await inv('call', ids);
    if (r === 'started') system('hat einen Anruf gestartet', { call: 'started' });
    else toast('Zum laufenden Gespräch eingeladen.');
  } catch (e) { toast(clean(e), true); }
};
$('#btnWatch').onclick = async () => {
  try { await inv('watch', memberIds()); system('hat „Zusammen schauen“ gestartet – die Einladung kommt gleich', { watch: 'started' }); } catch (e) { toast(clean(e), true); }
};
$('#btnScreen').onclick = async () => {
  const ids = memberIds();
  if (ids.length === 1) { try { await inv('screen', ids[0]); } catch (e) { toast(clean(e), true); } return; }
  // Gruppe: Bildschirm zeigen geht an eine Person – oder im Anruf an alle
  dialog(h('h2', {}, '🖥️ Bildschirm zeigen'),
    h('p', { class: 'muted' }, 'An eine Person direkt zeigen – oder einen Anruf starten und im Anruf für alle teilen (Knopf „Bildschirm“ im Sprachchat).'),
    h('div', { class: 'people' }, ...others(current).map((m) => h('label', { onclick: async () => { closeDialog(); try { await inv('screen', m.id); } catch (e) { toast(clean(e), true); } } }, avatar(m), m.name))),
    h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeDialog }, 'Abbrechen'), h('button', { class: 'btn', onclick: () => { closeDialog(); $('#btnCall').click(); } }, '📞 Anruf starten')));
};

// ---------------------------------------------------------------- Gruppen
function dialog(...kids) { $('#dialog').replaceChildren(...kids.filter(Boolean)); $('#overlay').classList.remove('hidden'); }
function closeDialog() { $('#overlay').classList.add('hidden'); }
$('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeDialog(); });

function peoplePicker(list, chosen) {
  return h('div', { class: 'people' }, ...list.map((f) => {
    const cb = h('input', { type: 'checkbox', checked: chosen.has(f.id), onchange: () => (cb.checked ? chosen.add(f.id) : chosen.delete(f.id)) });
    return h('label', {}, cb, avatar(f), f.name);
  }));
}

$('#newGroup').onclick = () => {
  if (!friends.length) { toast('Füge zuerst Freunde hinzu.', true); return; }
  const name = h('input', { type: 'text', placeholder: 'z.B. Familie', maxlength: 40 });
  const icon = h('input', { type: 'text', value: '👥', maxlength: 8, style: 'width:70px' });
  const chosen = new Set();
  dialog(h('h2', {}, '＋ Neue Gruppe'),
    h('label', { class: 'f' }, 'Name', name), h('label', { class: 'f' }, 'Symbol (Emoji)', icon),
    h('div', { class: 'f' }, 'Wer ist dabei?', peoplePicker(friends, chosen)),
    h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeDialog }, 'Abbrechen'),
      h('button', { class: 'btn', onclick: async () => {
        if (!name.value.trim()) { name.focus(); return; }
        if (!chosen.size) { toast('Wähle mindestens eine Person.', true); return; }
        try { const id = ok(await sb.rpc('chat_group_create', { p_name: name.value.trim(), p_members: [...chosen], p_icon: icon.value.trim() || null })); closeDialog(); await loadList(); openConv(id); }
        catch (e) { toast(clean(e), true); }
      } }, 'Erstellen')));
  name.focus();
};

$('#btnInfo').onclick = () => {
  const c = current;
  const mute = h('label', { class: 'f', style: 'flex-direction:row;align-items:center;gap:8px;color:inherit' },
    h('input', { type: 'checkbox', checked: c.muted, onchange: async (e) => {
      try { ok(await sb.from('chat_members').update({ muted: e.target.checked }).eq('conversation_id', c.id).eq('user_id', me.id)); await loadList(); } catch (er) { toast(clean(er), true); }
    } }), 'Stumm – keine Benachrichtigungen für dieses Gespräch');
  if (c.kind !== 'group') {
    dialog(h('h2', {}, convName(c)), mute, h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: closeDialog }, 'Fertig')));
    return;
  }
  const name = h('input', { type: 'text', value: c.name || '', maxlength: 40 });
  const icon = h('input', { type: 'text', value: c.icon || '👥', maxlength: 8, style: 'width:70px' });
  const inGroup = new Set((c.members || []).map((m) => m.id));
  const addable = friends.filter((f) => !inGroup.has(f.id));
  const add = new Set();
  dialog(h('h2', {}, `${c.icon || '👥'} Gruppe`),
    h('label', { class: 'f' }, 'Name', name), h('label', { class: 'f' }, 'Symbol', icon),
    h('div', { class: 'f' }, `Mitglieder (${(c.members || []).length})`, h('div', { class: 'people' }, ...(c.members || []).map((m) => h('label', { style: 'cursor:default' }, avatar(m), m.id === me.id ? `${m.name} (du)` : m.name)))),
    addable.length ? h('div', { class: 'f' }, 'Dazuholen', peoplePicker(addable, add)) : null,
    mute,
    h('div', { class: 'foot' },
      h('button', { class: 'btn ghost', onclick: async () => {
        if (!confirm(`„${c.name}“ wirklich verlassen?`)) return;
        try { ok(await sb.rpc('chat_leave', { p_conv: c.id })); closeDialog(); current = null; ['#chatHead', '#msgs', '#composer'].forEach((s) => $(s).classList.add('hidden')); $('#emptyChat').classList.remove('hidden'); await loadList(); }
        catch (e) { toast(clean(e), true); }
      } }, 'Gruppe verlassen'),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', onclick: closeDialog }, 'Abbrechen'),
      h('button', { class: 'btn', onclick: async () => {
        try { ok(await sb.rpc('chat_group_update', { p_conv: c.id, p_name: name.value.trim() || null, p_icon: icon.value.trim(), p_add: add.size ? [...add] : null })); closeDialog(); await loadList(); }
        catch (e) { toast(clean(e), true); }
      } }, 'Speichern')));
};

start().catch((e) => toast(clean(e), true));
