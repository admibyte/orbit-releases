// Rezept-Hilfen (Zutaten lesen/umrechnen, Zeiten, Timer in Schritten) – gemeinsam genutzt von
// Orbit (PC), der Handy-Webseite und der Import-Funktion in Supabase. Setzt globalThis.RecipeText.
(function () {
  const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅕': 0.2 };
  // Einheiten (Schreibweise wie angezeigt); Schlüssel klein geschrieben ohne Punkt
  const UNITS = {
    g: 'g', gr: 'g', gramm: 'g', kg: 'kg', mg: 'mg', ml: 'ml', l: 'l', liter: 'l', cl: 'cl', dl: 'dl',
    el: 'EL', essl: 'EL', esslöffel: 'EL', tl: 'TL', teel: 'TL', teelöffel: 'TL', msp: 'Msp.', messerspitze: 'Msp.',
    prise: 'Prise', prisen: 'Prise', pck: 'Pck.', päckchen: 'Pck.', pkg: 'Pck.', packung: 'Pck.', dose: 'Dose', dosen: 'Dose',
    becher: 'Becher', bund: 'Bund', zehe: 'Zehe', zehen: 'Zehe', stück: 'Stück', stk: 'Stück', st: 'Stück', scheibe: 'Scheibe', scheiben: 'Scheibe',
    tasse: 'Tasse', tassen: 'Tasse', glas: 'Glas', gläser: 'Glas', würfel: 'Würfel', zweig: 'Zweig', zweige: 'Zweig', blatt: 'Blatt', blätter: 'Blatt',
    handvoll: 'Handvoll', schuss: 'Schuss', spritzer: 'Spritzer', tropfen: 'Tropfen', kopf: 'Kopf', knolle: 'Knolle', stange: 'Stange', stangen: 'Stange',
    cup: 'Cup', cups: 'Cup', tbsp: 'EL', tsp: 'TL', oz: 'oz', lb: 'lb'
  };
  const NUM = '(?:\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔⅛⅕])?|[½¼¾⅓⅔⅛⅕])';
  const RE = new RegExp(`^\\s*(${NUM})(?:\\s*(?:-|–|bis)\\s*(${NUM}))?\\s*(.*)$`, 'i');

  function num(s) {
    if (!s) return null;
    const mixed = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s.trim());
    if (mixed) return Number(mixed[3]) ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : null;
    s = s.replace(/\s+/g, '');
    let v = 0;
    const f = s.match(/[½¼¾⅓⅔⅛⅕]/);
    if (f) { v += FRAC[f[0]]; s = s.replace(f[0], ''); }
    if (/^\d+\/\d+$/.test(s)) { const [a, b] = s.split('/').map(Number); return b ? v + a / b : null; }
    if (s) v += Number(s.replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  }

  // "200 g Mehl" -> { amount: 200, unit: 'g', name: 'Mehl' }; "2-3 Zwiebeln" -> amount 2, amount2 3
  function parseIngredient(line) {
    line = String(line || '').replace(/\s+/g, ' ').trim();
    if (!line) return null;
    const g = /^(?:#+\s*|für\s+(?:den|die|das)\s+.+:$)/i.exec(line);
    if (g || /:$/.test(line)) return { group: line.replace(/^#+\s*/, '').replace(/:$/, '') };
    const m = RE.exec(line);
    if (!m) return { amount: null, unit: '', name: line };
    const amount = num(m[1]);
    const amount2 = m[2] ? num(m[2]) : null;
    let rest = m[3].trim();
    let unit = '';
    const um = /^([A-Za-zÄÖÜäöüß]+)\.?(?=\s|$)/.exec(rest);
    if (um && UNITS[um[1].toLowerCase()]) { unit = UNITS[um[1].toLowerCase()]; rest = rest.slice(um[0].length).trim(); }
    else { const um2 = /^(g|kg|ml|l)(?=[A-ZÄÖÜ])/.exec(rest); if (um2) { unit = UNITS[um2[1]]; rest = rest.slice(um2[0].length).trim(); } }
    const r = { amount, unit, name: rest.replace(/^(?:of|von)\s+/i, '') || line };
    if (amount2 != null) r.amount2 = amount2;
    return r;
  }

  function fmtNum(v) {
    if (v == null) return '';
    const whole = Math.floor(v + 1e-9);
    const frac = v - whole;
    const map = [[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾']];
    if (v < 20) for (const [f, s] of map) if (Math.abs(frac - f) < 0.03) return whole ? `${whole}${s}` : s;
    if (v >= 100) return String(Math.round(v / 5) * 5);
    if (v >= 10) return String(Math.round(v));
    return String(Math.round(v * 10) / 10).replace('.', ',');
  }

  // Zutat für eine andere Portionenzahl als Text
  function formatIngredient(ing, factor = 1) {
    if (!ing) return '';
    if (ing.group) return ing.group;
    const a = ing.amount != null ? fmtNum(ing.amount * factor) : '';
    const a2 = ing.amount2 != null ? `–${fmtNum(ing.amount2 * factor)}` : '';
    return [a + a2, ing.unit, ing.name].filter(Boolean).join(' ');
  }

  // ISO-Dauer "PT1H30M" -> 90 (Minuten)
  function isoMinutes(s) {
    if (s == null) return null;
    if (typeof s === 'number') return Math.round(s);
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i.exec(String(s).trim());
    if (!m) { const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; }
    const v = (Number(m[1] || 0) * 1440) + (Number(m[2] || 0) * 60) + Number(m[3] || 0) + Math.round(Number(m[4] || 0) / 60);
    return v || null;
  }

  // Zeit in einem Schritt finden ("20 Minuten köcheln", "1 Std. backen", "ca. 1,5 Stunden") -> Sekunden
  function stepTimer(text) {
    const m = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?))?\s*(min(?:uten|\.)?|minutes?|std\.?|stunden?|hours?|h\b|sek(?:unden|\.)?|seconds?)/i.exec(String(text || ''));
    if (!m) return null;
    const v = Number((m[2] || m[1]).replace(',', '.'));
    const u = m[3].toLowerCase();
    const sec = /^(std|stunde|hour|h)/.test(u) ? v * 3600 : /^(sek|second)/.test(u) ? v : v * 60;
    return sec >= 10 && sec <= 86400 ? Math.round(sec) : null;
  }

  function fmtMinutes(min) {
    if (!min) return '';
    if (min < 60) return `${min} Min.`;
    const h = Math.floor(min / 60), r = min % 60;
    return r ? `${h} Std. ${r} Min.` : `${h} Std.`;
  }

  // Zutaten-Text (eine Zeile pro Zutat) <-> Liste
  const parseLines = (text) => String(text || '').split(/\r?\n/).map(parseIngredient).filter(Boolean);
  const toLines = (list) => (list || []).map((i) => (i.group ? `${i.group}:` : formatIngredient(i))).join('\n');

  // Einkaufslisten-Text: "Mehl (200 g)"
  function shoppingText(ing, factor = 1) {
    if (!ing || ing.group) return '';
    const amt = [ing.amount != null ? fmtNum(ing.amount * factor) + (ing.amount2 != null ? `–${fmtNum(ing.amount2 * factor)}` : '') : '', ing.unit].filter(Boolean).join(' ');
    return (amt ? `${ing.name} (${amt})` : ing.name).slice(0, 120);
  }

  globalThis.RecipeText = { parseIngredient, formatIngredient, fmtNum, isoMinutes, stepTimer, fmtMinutes, parseLines, toLines, shoppingText };
})();
