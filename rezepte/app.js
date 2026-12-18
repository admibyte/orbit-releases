// Rezepte-App: Liste, Rezept, Bearbeiten, Kochmodus, Timer, Einkaufsliste, Teilen.
// Läuft gleich in Orbit (PC) und im Handy-Browser; Navigation über #/… damit "Zurück" am Handy funktioniert.
const R = window.RecipeText;
const D = window.D;
const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const clean = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

let toastT = 0;
function toast(text, err = false) {
  const t = $('#toast');
  t.textContent = text; t.className = `toast${err ? ' err' : ''}`;
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), err ? 6000 : 3500);
}
function sheet(...kids) {
  $('#sheet-box').replaceChildren(...kids.filter((k) => k != null && k !== false));
  $('#sheet').classList.remove('hidden');
}
function closeSheet() { $('#sheet').classList.add('hidden'); }
$('#sheet').addEventListener('mousedown', (e) => { if (e.target.id === 'sheet') closeSheet(); });

let recipes = [];
let filter = { q: '', tag: '', fav: false };
const go = (hash) => { location.hash = hash; };

// ---------------------------------------------------------------- Start
async function start() {
  if (D.orbit) document.body.classList.add('orbit');
  const token = new URLSearchParams(location.search).get('r');
  let logged = false;
  try { logged = await D.init(); } catch (e) { app.replaceChildren(errorBox(e)); return; }
  if (token) return showPublic(token, logged);
  if (!logged) return showLogin();
  D.onChange(() => { reload().then(route); });
  await reload();
  window.addEventListener('hashchange', route);
  route();
}

function errorBox(e) {
  return h('div', { class: 'center' }, h('div', { class: 'big' }, '😕'), h('p', {}, clean(e)),
    /profiles|foreign key|violates/.test(clean(e)) ? h('p', { class: 'muted' }, 'Bitte melde dich einmal in Orbit am PC an, dann klappt es auch hier.') : null);
}

function showLogin() {
  app.replaceChildren(h('div', { class: 'center login' },
    h('div', { class: 'big' }, '🍳'), h('h1', {}, 'Unser Kochbuch'),
    h('p', { class: 'muted' }, 'Melde dich mit demselben Discord-Konto an wie in Orbit.'),
    h('button', { class: 'btn big-btn', onclick: () => D.login() }, 'Mit Discord anmelden'),
    h('p', { class: 'muted small' }, 'Tipp: Danach im Browser-Menü „Zum Startbildschirm hinzufügen“ – dann gibt es die Rezepte wie eine App.')));
}

async function reload() {
  try { recipes = await D.list(); } catch (e) { toast(clean(e), true); }
}

function route() {
  const [, view, id] = (location.hash || '#/').split('/');
  stopCook();
  if (view === 'r' && id) return showRecipe(id);
  if (view === 'edit') return showEdit(id || null);
  if (view === 'cook' && id) return showCook(id);
  return showList();
}

// ---------------------------------------------------------------- Liste
function showList() {
  document.title = 'Rezepte';
  const tags = topTags();
  const search = h('input', { class: 'search', type: 'search', placeholder: '🔍 Rezept oder Zutat suchen …', value: filter.q });
  const grid = h('div', { class: 'grid' });
  const draw = () => {
    const q = filter.q.trim().toLowerCase();
    const list = recipes.filter((r) => (!filter.fav || r.fav) && (!filter.tag || (r.tags || []).includes(filter.tag)) &&
      (!q || r.title.toLowerCase().includes(q) || (r.tags || []).some((t) => t.toLowerCase().includes(q)) || (r._ing || '').includes(q)));
    grid.replaceChildren(...list.map(card));
    if (!list.length) grid.append(h('div', { class: 'empty' }, recipes.length ? 'Nichts gefunden.' : h('span', {}, h('div', { class: 'big' }, '📖'), 'Noch keine Rezepte. Leg los mit „＋ Rezept“ oder übernimm eins aus einem Link.')));
  };
  search.addEventListener('input', () => { filter.q = search.value; draw(); });
  const chip = (label, on, fn) => h('button', { class: `chip${on ? ' on' : ''}`, onclick: fn }, label);
  const chips = h('div', { class: 'chips' },
    chip('⭐ Favoriten', filter.fav, () => { filter.fav = !filter.fav; showList(); }),
    ...tags.map((t) => chip(t, filter.tag === t, () => { filter.tag = filter.tag === t ? '' : t; showList(); })));
  app.replaceChildren(
    h('header', { class: 'bar' },
      h('h1', { class: 'ellipsis grow' }, '🍳 ', D.book ? D.book.name : 'Kochbuch'),
      h('button', { class: 'btn ghost', title: 'Aus Link übernehmen', onclick: importDialog }, '🔗', h('span', { class: 'wide' }, ' Aus Link')),
      h('button', { class: 'btn', onclick: () => go('#/edit') }, '＋', h('span', { class: 'wide' }, ' Rezept')),
      h('button', { class: 'btn ghost icon', title: 'Kochbuch-Einstellungen', onclick: bookDialog }, '⚙️')),
    h('div', { class: 'tools' }, search, chips),
    grid);
  draw();
}

function topTags() {
  const n = new Map();
  for (const r of recipes) for (const t of r.tags || []) n.set(t, (n.get(t) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => x[0]);
}

function card(r) {
  const img = r.image_url ? h('img', { src: r.image_url, loading: 'lazy', alt: '' }) : h('div', { class: 'noimg' }, '🍽️');
  return h('a', { class: `card${r.import_pending ? ' pending' : ''}`, href: `#/r/${r.id}` },
    h('div', { class: 'thumb' }, img, r.fav ? h('span', { class: 'favmark' }, '⭐') : null),
    h('div', { class: 'cbody' },
      h('div', { class: 'ctitle' }, r.title),
      h('div', { class: 'cmeta' }, r.import_pending ? '⏳ wird am PC übernommen' : r.import_error ? '⚠️ Übernehmen fehlgeschlagen' : [r.total_min ? `⏱ ${R.fmtMinutes(r.total_min)}` : '', (r.tags || []).slice(0, 2).join(' · ')].filter(Boolean).join('  '))));
}

// ---------------------------------------------------------------- Rezept ansehen
let current = null, factor = 1, servings = 4;
async function showRecipe(id) {
  try { current = await D.get(id); } catch (e) { app.replaceChildren(errorBox(e)); return; }
  servings = current.servings; factor = 1;
  renderRecipe(current, { own: true });
}

function renderRecipe(r, { own, token, logged } = {}) {
  document.title = r.title;
  const checked = new Set();
  const ingBox = h('ul', { class: 'ings' });
  const drawIng = () => {
    factor = servings / (r.servings || 4);
    ingBox.replaceChildren(...(r.ingredients || []).map((ing, i) => ing.group
      ? h('li', { class: 'group' }, ing.group)
      : h('li', { class: checked.has(i) ? 'done' : '', onclick: (e) => { checked.has(i) ? checked.delete(i) : checked.add(i); e.currentTarget.classList.toggle('done'); } },
        h('span', { class: 'amt' }, [ing.amount != null ? R.fmtNum(ing.amount * factor) + (ing.amount2 != null ? `–${R.fmtNum(ing.amount2 * factor)}` : '') : '', ing.unit].filter(Boolean).join(' ')),
        h('span', { class: 'iname' }, ing.name))));
    sv.textContent = `${servings} ${servings === 1 ? 'Portion' : 'Portionen'}`;
  };
  const sv = h('b', {});
  const stepper = h('div', { class: 'stepper' },
    h('button', { class: 'btn ghost round', onclick: () => { if (servings > 1) { servings--; drawIng(); } } }, '−'), sv,
    h('button', { class: 'btn ghost round', onclick: () => { if (servings < 100) { servings++; drawIng(); } } }, '＋'));
  drawIng();

  const steps = h('ol', { class: 'steps' }, ...(r.steps || []).map((s) => /^— .* —$/.test(s.text)
    ? h('li', { class: 'section' }, s.text.replace(/^— | —$/g, ''))
    : h('li', {}, h('p', {}, s.text), s.timer ? h('button', { class: 'btn ghost small', onclick: () => startTimer(s.timer, r.title, s.text) }, `⏱ ${fmtTimer(s.timer)} starten`) : null)));

  const favBtn = h('button', { class: 'btn ghost', title: 'Favorit', onclick: async () => {
    try { await D.fav(r.id, !r.fav); r.fav = !r.fav; favBtn.textContent = r.fav ? '⭐ Favorit' : '☆ Favorit'; reload(); } catch (e) { toast(clean(e), true); }
  } }, r.fav ? '⭐ Favorit' : '☆ Favorit');
  const actions = own ? h('div', { class: 'actions' },
    h('button', { class: 'btn', onclick: () => go(`#/cook/${r.id}`) }, '👨‍🍳 Kochmodus'),
    h('button', { class: 'btn ghost', onclick: () => shoppingDialog(r, checked) }, '🛒 Einkaufsliste'),
    favBtn,
    h('button', { class: 'btn ghost', onclick: () => shareDialog(r) }, '🔗 Teilen'),
    h('button', { class: 'btn ghost', onclick: () => go(`#/edit/${r.id}`) }, '✏️ Bearbeiten')) : null;

  const meta = [r.prep_min ? `Vorbereitung ${R.fmtMinutes(r.prep_min)}` : '', r.total_min ? `Gesamt ${R.fmtMinutes(r.total_min)}` : ''].filter(Boolean).join(' · ');
  app.replaceChildren(
    h('header', { class: 'bar' },
      own || logged ? h('button', { class: 'btn ghost icon', onclick: () => (own ? go('#/') : (location.href = D.webUrl)) }, '←') : null,
      h('span', { class: 'grow' }),
      token ? h('button', { class: 'btn', onclick: () => copyShared(token, logged) }, '📥 In mein Kochbuch') : null),
    h('article', { class: 'recipe' },
      r.image_url ? h('img', { class: 'hero', src: r.image_url, alt: '' }) : null,
      h('h1', {}, r.title),
      r.von ? h('p', { class: 'muted' }, `Geteilt von ${r.von}`) : null,
      meta ? h('p', { class: 'muted' }, '⏱ ', meta) : null,
      (r.tags || []).length ? h('div', { class: 'chips' }, ...(r.tags || []).map((t) => h('span', { class: 'chip static' }, t))) : null,
      r.description ? h('p', { class: 'desc' }, r.description) : null,
      r.import_error ? h('p', { class: 'warn' }, `⚠️ ${r.import_error}`) : null,
      actions,
      h('div', { class: 'cols' },
        h('section', { class: 'ingsec' }, h('div', { class: 'sechead' }, h('h2', {}, 'Zutaten'), stepper), ingBox,
          h('p', { class: 'muted small' }, 'Tipp: Antippen zum Abhaken.')),
        h('section', {}, h('h2', {}, 'Zubereitung'), steps)),
      r.notes ? h('section', {}, h('h2', {}, 'Notizen'), h('p', { class: 'desc' }, r.notes)) : null,
      r.source_url ? h('p', { class: 'muted small' }, 'Quelle: ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); D.openLink(r.source_url); } }, hostOf(r.source_url))) : null));
  window.scrollTo(0, 0);
}
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

// ---------------------------------------------------------------- Einkaufsliste
async function shoppingDialog(r, checked) {
  let lists;
  try { lists = await D.shopLists(); } catch (e) { toast(clean(e), true); return; }
  if (!lists.length) { toast('Du hast noch keine Einkaufsliste – leg in Orbit eine an.', true); return; }
  let listId = lists[0].id;
  const items = (r.ingredients || []).map((ing, i) => ({ ing, i })).filter((x) => !x.ing.group);
  const pick = new Set(items.filter((x) => !checked.has(x.i)).map((x) => x.i));
  const box = h('div', { class: 'checklist' }, ...items.map(({ ing, i }) => {
    const cb = h('input', { type: 'checkbox', checked: pick.has(i), onchange: () => (cb.checked ? pick.add(i) : pick.delete(i)) });
    return h('label', {}, cb, R.shoppingText(ing, factor));
  }));
  const sel = h('select', { onchange: () => { listId = Number(sel.value); } }, ...lists.map((l) => h('option', { value: l.id }, l.name)));
  sheet(h('h2', {}, '🛒 Auf die Einkaufsliste'),
    lists.length > 1 ? h('label', { class: 'field' }, 'Liste', sel) : null,
    h('p', { class: 'muted small' }, 'Was du schon zu Hause hast, einfach abwählen.'), box,
    h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Abbrechen'),
      h('button', { class: 'btn', onclick: async () => {
        const texts = items.filter((x) => pick.has(x.i)).map((x) => R.shoppingText(x.ing, factor)).filter(Boolean);
        try { await D.addShopping(listId, texts); closeSheet(); toast(`${texts.length} Zutaten stehen auf der Einkaufsliste.`); } catch (e) { toast(clean(e), true); }
      } }, 'Hinzufügen')));
}

// ---------------------------------------------------------------- Teilen
async function shareDialog(r) {
  let link;
  try { link = await D.share(r.id, true); } catch (e) { toast(clean(e), true); return; }
  const inp = h('input', { type: 'text', value: link, readonly: true, onclick: () => inp.select() });
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast('Link kopiert.'); } catch { inp.select(); document.execCommand('copy'); toast('Link kopiert.'); } };
  sheet(h('h2', {}, '🔗 Rezept teilen'),
    h('p', { class: 'muted' }, 'Jeder mit diesem Link kann das Rezept ansehen – auch ohne Orbit. Wer Orbit hat, kann es mit einem Klick in sein Kochbuch übernehmen.'),
    inp,
    h('div', { class: 'foot' },
      h('button', { class: 'btn ghost', onclick: async () => { await D.share(r.id, false); closeSheet(); toast('Link ist nicht mehr gültig.'); } }, 'Link abschalten'),
      navigator.share && !D.orbit ? h('button', { class: 'btn ghost', onclick: () => navigator.share({ title: r.title, url: link }).catch(() => {}) }, 'Senden …') : null,
      h('button', { class: 'btn', onclick: copy }, 'Kopieren')));
}

async function showPublic(token, logged) {
  let r;
  try { r = await D.publicRecipe(token); } catch (e) { app.replaceChildren(errorBox(e)); return; }
  if (!r) { app.replaceChildren(errorBox(new Error('Dieses Rezept gibt es nicht mehr oder der Link wurde abgeschaltet.'))); return; }
  servings = r.servings || 4; factor = 1;
  renderRecipe(r, { own: false, token, logged });
}

async function copyShared(token, logged) {
  if (!logged) { toast('Bitte zuerst anmelden …'); D.login(); return; }
  try { const id = await D.copy(token); location.href = `${location.pathname}#/r/${id}`; } catch (e) { toast(clean(e), true); }
}

// ---------------------------------------------------------------- Aus Link übernehmen
function importDialog() {
  const inp = h('input', { type: 'url', placeholder: 'https://www.chefkoch.de/rezepte/…' });
  const status = h('p', { class: 'muted small' }, D.orbit ? 'Funktioniert mit den meisten Rezeptseiten (Chefkoch, Lecker, EatSmarter, Küchengötter …).' : 'Funktioniert mit den meisten Rezeptseiten.');
  const btn = h('button', { class: 'btn', onclick: run }, 'Übernehmen');
  async function run() {
    const url = inp.value.trim();
    if (!/^https?:\/\//.test(url)) { inp.focus(); return; }
    btn.disabled = true; status.textContent = '⏳ Rezept wird gelesen …';
    try {
      const rec = await D.importUrl(url);
      closeSheet();
      draft = { ...rec, source_url: url };
      if (rec.partial) toast('Auf der Seite war kein vollständiges Rezept – bitte Zutaten und Schritte ergänzen.', true);
      go('#/edit/neu');
    } catch (e) {
      btn.disabled = false;
      if (e.blocked) {
        status.replaceChildren('Diese Seite lässt keine Server rein. ', h('b', {}, 'Orbit am PC kann es trotzdem übernehmen'), ' – sobald Orbit bei euch läuft, erscheint das Rezept automatisch.');
        btn.textContent = 'Am PC übernehmen lassen';
        btn.onclick = async () => { try { await D.savePending(url); closeSheet(); toast('Gemerkt – Orbit am PC übernimmt das Rezept.'); await reload(); showList(); } catch (er) { toast(clean(er), true); } };
      } else status.textContent = `😕 ${clean(e)}`;
    }
  }
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  sheet(h('h2', {}, '🔗 Rezept aus Link übernehmen'), inp, status, h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Abbrechen'), btn));
  navigator.clipboard && navigator.clipboard.readText && navigator.clipboard.readText().then((t) => { if (/^https?:\/\/\S+$/.test(t.trim()) && !inp.value) inp.value = t.trim(); }).catch(() => {});
  setTimeout(() => inp.focus(), 50);
}

// ---------------------------------------------------------------- Bearbeiten
let draft = null;
async function showEdit(id) {
  let r;
  if (id === 'neu' && draft) r = draft;
  else if (id && id !== 'neu') { try { r = await D.get(id); } catch (e) { app.replaceChildren(errorBox(e)); return; } }
  else r = { title: '', servings: 4, ingredients: [], steps: [], tags: [] };
  draft = null;
  document.title = r.id ? `${r.title} bearbeiten` : 'Neues Rezept';
  let image = r.image_url || null;
  const preview = h('div', { class: 'imgpick' });
  const drawImg = () => preview.replaceChildren(image ? h('img', { src: image, alt: '' }) : h('div', { class: 'noimg' }, '📷'),
    h('div', { class: 'imgbtns' },
      h('button', { class: 'btn ghost small', type: 'button', onclick: chooseImage }, image ? 'Anderes Foto' : 'Foto hinzufügen'),
      image ? h('button', { class: 'btn ghost small', type: 'button', onclick: () => { image = null; drawImg(); } }, 'Entfernen') : null));
  const file = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: async () => {
    if (!file.files[0]) return;
    toast('Foto wird hochgeladen …');
    try { image = await D.uploadFile(file.files[0]); drawImg(); toast('Foto ist drin.'); } catch (e) { toast(clean(e), true); }
  } });
  async function chooseImage() {
    if (D.orbit) { try { const u = await D.pickImage(); if (u) { image = u; drawImg(); } } catch (e) { toast(clean(e), true); } }
    else file.click();
  }
  drawImg();

  const f = {
    title: h('input', { type: 'text', value: r.title, placeholder: 'z.B. Omas Lasagne', maxlength: 120 }),
    servings: h('input', { type: 'number', min: 1, max: 100, value: r.servings || 4 }),
    prep: h('input', { type: 'number', min: 0, max: 10000, value: r.prep_min || '', placeholder: 'Min.' }),
    total: h('input', { type: 'number', min: 0, max: 10000, value: r.total_min || '', placeholder: 'Min.' }),
    desc: h('textarea', { rows: 2, placeholder: 'Kurze Beschreibung (optional)' }),
    ings: h('textarea', { rows: 10, placeholder: '200 g Mehl\n2 Eier\n1 Prise Salz\n\nFür die Soße:\n400 g Tomaten' }),
    steps: h('textarea', { rows: 10, placeholder: 'Einen Schritt pro Absatz.\n\nZwiebeln würfeln und anbraten.\n\nAlles 20 Minuten köcheln lassen.' }),
    tags: h('input', { type: 'text', value: (r.tags || []).join(', '), placeholder: 'z.B. Schnell, Kinder mögen\'s, Backen' }),
    notes: h('textarea', { rows: 3, placeholder: 'Eigene Notizen, z.B. „weniger Salz nehmen“' }),
    source: h('input', { type: 'url', value: r.source_url || '', placeholder: 'Link zum Original (optional)' })
  };
  f.desc.value = r.description || '';
  f.ings.value = R.toLines(r.ingredients);
  f.steps.value = (r.steps || []).map((s) => s.text).join('\n\n');
  f.notes.value = r.notes || '';
  const field = (label, el, hint) => h('label', { class: 'field' }, label, el, hint ? h('span', { class: 'muted small' }, hint) : null);

  async function save() {
    const title = f.title.value.trim();
    if (!title) { f.title.focus(); toast('Bitte einen Namen eingeben.', true); return; }
    const stepTexts = f.steps.value.split(/\n\s*\n|\r?\n(?=\s*\d+[.)]\s)/).map((s) => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
    const oneLine = stepTexts.length === 1 && f.steps.value.includes('\n') ? f.steps.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : stepTexts;
    const rec = {
      id: r.id, cookbook_id: r.cookbook_id, title, image_url: image, description: f.desc.value.trim(),
      servings: Math.max(1, Math.min(100, Number(f.servings.value) || 4)),
      prep_min: Number(f.prep.value) || null, total_min: Number(f.total.value) || null,
      ingredients: R.parseLines(f.ings.value).slice(0, 150),
      steps: oneLine.map((text) => { const timer = R.stepTimer(text); return timer ? { text, timer } : { text }; }).slice(0, 80),
      tags: [...new Set(f.tags.value.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 10),
      notes: f.notes.value.trim(), source_url: f.source.value.trim() || null
    };
    try { const nid = await D.save(rec); await reload(); toast('Gespeichert.'); go(`#/r/${nid}`); } catch (e) { toast(clean(e), true); }
  }
  async function del() {
    sheet(h('h2', {}, `„${r.title}“ löschen?`), h('p', { class: 'muted' }, 'Das Rezept verschwindet für alle im Kochbuch.'),
      h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Abbrechen'),
        h('button', { class: 'btn danger', onclick: async () => { closeSheet(); try { await D.remove(r.id); await reload(); toast('Gelöscht.'); go('#/'); } catch (e) { toast(clean(e), true); } } }, 'Löschen')));
  }

  app.replaceChildren(
    h('header', { class: 'bar' },
      h('button', { class: 'btn ghost icon', onclick: () => history.back() }, '←'),
      h('h1', {}, r.id ? 'Bearbeiten' : 'Neues Rezept'), h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: save }, 'Speichern')),
    h('form', { class: 'edit', onsubmit: (e) => { e.preventDefault(); save(); } },
      preview, file,
      field('Name', f.title),
      h('div', { class: 'row3' }, field('Portionen', f.servings), field('Vorbereitung', f.prep), field('Gesamtzeit', f.total)),
      field('Beschreibung', f.desc),
      field('Zutaten', f.ings, 'Eine Zutat pro Zeile, z.B. „200 g Mehl“. Zwischenüberschriften mit Doppelpunkt am Ende.'),
      field('Zubereitung', f.steps, 'Ein Schritt pro Absatz. Zeiten wie „20 Minuten“ werden automatisch zu Timern.'),
      field('Kategorien', f.tags, 'Mit Komma trennen.'),
      field('Notizen', f.notes),
      field('Quelle', f.source),
      h('div', { class: 'foot' }, r.id ? h('button', { class: 'btn ghost danger', type: 'button', onclick: del }, '🗑 Löschen') : null, h('span', { class: 'grow' }), h('button', { class: 'btn', type: 'submit' }, 'Speichern'))));
  if (!r.id) f.title.focus();
}

// ---------------------------------------------------------------- Kochmodus
let cooking = false;
async function showCook(id) {
  let r;
  try { r = current && current.id === id ? current : await D.get(id); } catch (e) { app.replaceChildren(errorBox(e)); return; }
  const steps = (r.steps || []).filter((s) => !/^— .* —$/.test(s.text));
  if (!steps.length) { toast('Dieses Rezept hat noch keine Schritte.', true); go(`#/r/${id}`); return; }
  cooking = true; D._lockWanted = true; D.keepAwake(true);
  document.body.classList.add('cooking');
  let i = 0;
  const num = h('div', { class: 'cnum' });
  const text = h('div', { class: 'ctext' });
  const timerBtn = h('div', {});
  const bar = h('div', { class: 'cprogress' }, h('i', {}));
  const ingPanel = h('div', { class: 'cings hidden' }, h('h2', {}, `Zutaten (${servings} Portionen)`),
    h('ul', { class: 'ings' }, ...(r.ingredients || []).map((ing) => (ing.group ? h('li', { class: 'group' }, ing.group) : h('li', {}, R.formatIngredient(ing, servings / (r.servings || 4)))))));
  const draw = () => {
    num.textContent = `Schritt ${i + 1} von ${steps.length}`;
    text.textContent = steps[i].text;
    bar.firstChild.style.width = `${((i + 1) / steps.length) * 100}%`;
    timerBtn.replaceChildren(steps[i].timer ? h('button', { class: 'btn big-btn', onclick: () => startTimer(steps[i].timer, r.title, steps[i].text) }, `⏱ Timer ${fmtTimer(steps[i].timer)}`) : '');
    prev.disabled = i === 0;
    next.textContent = i === steps.length - 1 ? 'Fertig ✓' : 'Weiter ›';
  };
  const prev = h('button', { class: 'btn ghost big-btn', onclick: () => { if (i > 0) { i--; draw(); } } }, '‹ Zurück');
  const next = h('button', { class: 'btn big-btn', onclick: () => { if (i < steps.length - 1) { i++; draw(); } else { go(`#/r/${id}`); toast('Guten Appetit! 😋'); } } }, '');
  const stage = h('div', { class: 'cstage' }, num, text, timerBtn);
  // Wischen am Handy/Tablet
  let sx = null;
  stage.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 60) (dx < 0 ? next : prev).click(); sx = null; });
  app.replaceChildren(h('div', { class: 'cook' },
    h('header', { class: 'bar' },
      h('button', { class: 'btn ghost icon', onclick: () => go(`#/r/${id}`) }, '✕'),
      h('h1', { class: 'ellipsis' }, r.title), h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', onclick: () => ingPanel.classList.toggle('hidden') }, '🥕 Zutaten')),
    bar, ingPanel, stage, h('div', { class: 'cnav' }, prev, next)));
  window.onkeydown = (e) => { if (!cooking) return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next.click(); } if (e.key === 'ArrowLeft') prev.click(); if (e.key === 'Escape') go(`#/r/${id}`); };
  draw();
}
function stopCook() {
  if (!cooking) return;
  cooking = false; D._lockWanted = false; D.keepAwake(false);
  document.body.classList.remove('cooking');
  window.onkeydown = null;
}

// ---------------------------------------------------------------- Timer (laufen weiter, egal welche Seite offen ist)
const timers = [];
const fmtTimer = (sec) => { sec = Math.max(0, Math.round(sec)); const m = Math.floor(sec / 60), s = sec % 60; return sec >= 3600 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
function startTimer(sec, title, text) {
  const label = String(text).replace(/\s+/g, ' ').slice(0, 40);
  timers.push({ id: Math.random(), end: Date.now() + sec * 1000, label, title, rung: false });
  if ('Notification' in window && Notification.permission === 'default' && !D.orbit) Notification.requestPermission().catch(() => {});
  drawTimers();
  toast(`Timer läuft: ${fmtTimer(sec)}`);
}
let audio = null;
function ring() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    for (let k = 0; k < 6; k++) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = k % 2 ? 880 : 1175; o.connect(g); g.connect(audio.destination);
      const t = audio.currentTime + k * 0.35;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.start(t); o.stop(t + 0.32);
    }
  } catch { /* kein Ton möglich */ }
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
}
function drawTimers() {
  const box = $('#timers');
  box.replaceChildren(...timers.map((t) => {
    const left = (t.end - Date.now()) / 1000;
    return h('div', { class: `timer${left <= 0 ? ' ringing' : ''}` },
      h('span', { class: 'tl' }, left <= 0 ? '⏰ Fertig!' : `⏱ ${fmtTimer(left)}`), h('span', { class: 'tlabel' }, t.label),
      h('button', { class: 'btn ghost small', onclick: () => { timers.splice(timers.indexOf(t), 1); drawTimers(); } }, left <= 0 ? 'OK' : '✕'));
  }));
}
setInterval(() => {
  if (!timers.length) return;
  for (const t of timers) if (!t.rung && t.end <= Date.now()) {
    t.rung = true; ring();
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification('⏰ Timer fertig', { body: `${t.title}: ${t.label}` }); } catch { /* */ }
  }
  if (timers.some((t) => t.rung && Date.now() - t.end < 60000 && Math.floor((Date.now() - t.end) / 1000) % 8 === 0)) ring();
  drawTimers();
}, 1000);

// ---------------------------------------------------------------- Kochbuch-Einstellungen
async function bookDialog() {
  const b = D.book;
  const own = b.owner === D.user.id;
  const name = h('input', { type: 'text', value: b.name, maxlength: 40, disabled: !own });
  const people = h('div', { class: 'checklist' });
  const chosen = new Set(b.shared_with || []);
  if (own) {
    try {
      const fr = await D.friends();
      if (!fr.length) people.append(h('p', { class: 'muted small' }, 'Du hast noch keine Freunde in Orbit.'));
      for (const f of fr) { const cb = h('input', { type: 'checkbox', checked: chosen.has(f.id), onchange: () => (cb.checked ? chosen.add(f.id) : chosen.delete(f.id)) }); people.append(h('label', {}, cb, f.display_name || f.username)); }
    } catch (e) { people.append(h('p', { class: 'muted' }, clean(e))); }
  } else people.append(h('p', { class: 'muted small' }, 'Dieses Kochbuch wurde mit dir geteilt. Wer dabei ist, legt der Besitzer fest.'));
  let books = [];
  try { books = await D.books(); } catch { /* */ }
  const switcher = books.length > 1 ? h('label', { class: 'field' }, 'Kochbuch wechseln',
    h('select', { onchange: async (e) => { await D.useBook(Number(e.target.value)); closeSheet(); showList(); } }, ...books.map((x) => h('option', { value: x.id, selected: x.id === b.id }, x.name)))) : null;
  sheet(h('h2', {}, '⚙️ Kochbuch'),
    switcher,
    h('label', { class: 'field' }, 'Name', name),
    h('div', { class: 'field' }, 'Gemeinsam mit', people),
    D.inApp ? null : !D.orbit ? h('p', { class: 'muted small' }, 'Angemeldet als ', h('b', {}, (D.user.user_metadata && (D.user.user_metadata.full_name || D.user.user_metadata.name)) || 'du'), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); D.logout(); } }, 'Abmelden')) : h('p', { class: 'muted small' }, 'Fürs Handy: ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); D.openLink(D.webUrl); } }, D.webUrl), ' im Browser öffnen und „Zum Startbildschirm hinzufügen“.'),
    h('div', { class: 'foot' }, h('button', { class: 'btn ghost', onclick: closeSheet }, 'Schließen'),
      own ? h('button', { class: 'btn', onclick: async () => {
        try { await D.saveBook({ name: name.value.trim() || 'Unser Kochbuch', shared_with: [...chosen] }); closeSheet(); toast('Gespeichert.'); showList(); } catch (e) { toast(clean(e), true); }
      } }, 'Speichern') : null));
}

start();
