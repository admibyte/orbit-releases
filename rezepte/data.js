// Daten für die Rezepte-App – dieselbe Datei läuft in Orbit (PC) und auf der Handy-Webseite.
// In Orbit kommt die Anmeldung von Orbit selbst; im Browser meldet man sich mit Discord an.
(function () {
  const SB_URL = 'https://fmfmhxrmrbkzuyozinws.supabase.co';
  const SB_KEY = 'sb_publishable_unHzLkq8Fs2KdJKIqFooeQ_6DLRRA9P';
  const WEB = 'https://admibyte.github.io/orbit-releases/rezepte/';
  const orbit = window.orbit || null;
  // In der Orbit-Handy-App eingebettet: Anmeldung von der App übernehmen (kein zweites Anmelden)
  let appHost = null;
  try { appHost = !orbit && window.parent !== window && window.parent.OrbitHost ? window.parent.OrbitHost : null; } catch { appHost = null; }
  // In Orbit: nur den kurzlebigen Zugangsschlüssel von Orbit benutzen (Orbit erneuert ihn selbst). So bleibt Orbits
  // eigene Anmeldung unangetastet. Im Browser: normale Anmeldung mit Discord, bleibt auf dem Gerät gespeichert.
  let tok = null, tokAt = 0;
  async function orbitToken() {
    if (tok && Date.now() - tokAt < 4 * 60 * 1000) return tok;
    const s = await orbit.invoke('recipes:session');
    tok = s ? s.access_token : null; tokAt = Date.now();
    return tok;
  }
  const sb = orbit
    ? window.supabase.createClient(SB_URL, SB_KEY, { accessToken: orbitToken })
    : appHost
    ? window.supabase.createClient(SB_URL, SB_KEY, { accessToken: () => appHost.token() })
    : window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'orbit-rezepte' } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  let user = null, book = null;
  const jwtUser = (t) => { try { const p = JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); return { id: p.sub, user_metadata: p.user_metadata || {} }; } catch { return null; } };

  const D = {
    orbit: Boolean(orbit),
    inApp: Boolean(appHost),
    webUrl: WEB,
    get user() { return user; },
    get book() { return book; },

    async init() {
      if (orbit) {
        const t = await orbitToken();
        user = t ? jwtUser(t) : null;
        // Echtzeit-Verbindung mit frischem Schlüssel versorgen
        if (t) { sb.realtime.setAuth(t); setInterval(async () => { const n = await orbitToken().catch(() => null); if (n) sb.realtime.setAuth(n); }, 5 * 60 * 1000); }
      } else if (appHost) {
        const t = await appHost.token();
        user = t ? jwtUser(t) : null;
        if (t) { sb.realtime.setAuth(t); setInterval(async () => { const n = await appHost.token().catch(() => null); if (n) sb.realtime.setAuth(n); }, 5 * 60 * 1000); }
      } else {
        const session = (await sb.auth.getSession()).data.session;
        user = session ? session.user : null;
      }
      if (!user) return false;
      const id = ok(await sb.rpc('my_cookbook'));
      book = ok(await sb.from('cookbooks').select('*').eq('id', id).single());
      return true;
    },

    async login() {
      const back = location.href.split('#')[0];
      await sb.auth.signInWithOAuth({ provider: 'discord', options: { redirectTo: back } });
    },
    async logout() { await sb.auth.signOut(); location.reload(); },

    // ------------------------------------------------ Kochbücher
    async books() { return ok(await sb.from('cookbooks').select('*').order('id')); },
    async useBook(id) { book = ok(await sb.from('cookbooks').select('*').eq('id', id).single()); return book; },
    async saveBook(patch) { book = ok(await sb.from('cookbooks').update(patch).eq('id', book.id).select().single()); return book; },
    async friends() { return ok(await sb.rpc('get_friends')) || []; },

    // ------------------------------------------------ Rezepte
    async list() {
      const rows = ok(await sb.from('recipes').select('id, cookbook_id, title, image_url, tags, total_min, prep_min, servings, updated_at, import_pending, import_error, created_by, ingredients').order('updated_at', { ascending: false }));
      const favs = new Set(ok(await sb.from('recipe_favs').select('recipe_id')).map((f) => f.recipe_id));
      return rows.map(({ ingredients, ...r }) => ({ ...r, fav: favs.has(r.id), _ing: (ingredients || []).map((i) => i.name || '').join(' ').toLowerCase() }));
    },
    async get(id) {
      const r = ok(await sb.from('recipes').select('*').eq('id', id).single());
      const f = ok(await sb.from('recipe_favs').select('recipe_id').eq('recipe_id', id));
      return { ...r, fav: f.length > 0 };
    },
    async save(r) {
      const row = {
        title: r.title, description: r.description || '', image_url: r.image_url || null, servings: r.servings || 4,
        prep_min: r.prep_min || null, total_min: r.total_min || null, ingredients: r.ingredients || [], steps: r.steps || [],
        tags: r.tags || [], notes: r.notes || '', source_url: r.source_url || null, import_pending: false, import_error: null
      };
      if (r.id) return ok(await sb.from('recipes').update(row).eq('id', r.id).select('id').single()).id;
      return ok(await sb.from('recipes').insert({ ...row, cookbook_id: r.cookbook_id || book.id }).select('id').single()).id;
    },
    async remove(id) { ok(await sb.from('recipes').delete().eq('id', id)); },
    async fav(id, on) {
      if (on) ok(await sb.from('recipe_favs').upsert({ recipe_id: id, user_id: user.id }));
      else ok(await sb.from('recipe_favs').delete().eq('recipe_id', id).eq('user_id', user.id));
    },
    onChange(fn) {
      sb.channel('recipes').on('postgres_changes', { event: '*', schema: 'public', table: 'recipes' }, () => fn()).subscribe();
      if (orbit) orbit.on('recipes:changed', fn);
    },

    // ------------------------------------------------ Aus Link übernehmen
    async importUrl(url) {
      if (orbit) {
        const rec = await orbit.invoke('recipes:import', url);
        if (rec.image_url) rec.image_url = await orbit.invoke('recipes:rehost', book.id, rec.image_url);
        return rec;
      }
      const { data, error } = await sb.functions.invoke('recipe-import', { body: { url } });
      if (error) throw new Error('Das Rezept konnte nicht gelesen werden.');
      if (data.error) { const e = new Error(data.error.replace(/^BLOCKED:\s*/, '')); e.blocked = /^BLOCKED/.test(data.error); throw e; }
      return data.recipe;
    },
    // Handy: Seite sperrt Server aus -> Orbit am PC übernimmt es, sobald es läuft
    async savePending(url) {
      let host = url; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
      return ok(await sb.from('recipes').insert({ cookbook_id: book.id, title: `Rezept von ${host}`, description: 'Wird übernommen, sobald Orbit an einem PC läuft …', source_url: url, import_pending: true }).select('id').single()).id;
    },

    // ------------------------------------------------ Fotos
    async uploadFile(file) {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Das Bild kann nicht gelesen werden.')); i.src = URL.createObjectURL(file); });
      const scale = Math.min(1, 1400 / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
      const key = `${book.id}/${crypto.randomUUID()}.jpg`;
      ok(await sb.storage.from('recipe-images').upload(key, blob, { contentType: 'image/jpeg' }));
      return sb.storage.from('recipe-images').getPublicUrl(key).data.publicUrl;
    },
    async pickImage() { return orbit ? orbit.invoke('recipes:pickImage', book.id) : null; },

    // ------------------------------------------------ Einkaufsliste
    async shopLists() { return ok(await sb.from('shop_lists').select('id, name').order('id')); },
    async addShopping(listId, texts) {
      if (!texts.length) return;
      ok(await sb.from('shop_items').insert(texts.map((text) => ({ list_id: listId, text }))));
    },

    // ------------------------------------------------ Teilen
    async share(id, on = true) {
      const t = ok(await sb.rpc('recipe_share', { p_recipe: id, p_on: on }));
      return t ? `${WEB}?r=${encodeURIComponent(t)}` : null;
    },
    async publicRecipe(token) { return ok(await sb.rpc('recipe_public', { p_token: token })); },
    async copy(token) { return ok(await sb.rpc('recipe_copy', { p_token: token })); },

    // ------------------------------------------------ Sonstiges
    async keepAwake(on) {
      if (orbit) return orbit.invoke('recipes:awake', on);
      try {
        if (on && 'wakeLock' in navigator) D._lock = await navigator.wakeLock.request('screen');
        if (!on && D._lock) { await D._lock.release(); D._lock = null; }
      } catch { /* nicht unterstützt */ }
    },
    openLink(url) { if (orbit) orbit.invoke('recipes:openLink', url); else window.open(url, '_blank', 'noopener'); }
  };
  // Bildschirm-Sperre nach dem Zurückkehren in den Tab neu setzen
  document.addEventListener('visibilitychange', () => { if (!orbit && D._lockWanted && document.visibilityState === 'visible') D.keepAwake(true); });
  window.D = D;
})();
