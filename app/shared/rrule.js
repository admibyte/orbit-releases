// Serientermine: kleine RRULE-Auswertung (FREQ DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY bei WEEKLY).
// Läuft im Fenster (window.RRule), im Hauptprozess (require) und auf dem Server (gleiche Logik kopiert).
(function (root) {
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  function parse(rule) {
    const out = { freq: null, interval: 1, count: null, until: null, byday: null };
    const body = String(rule || '').replace(/^RRULE:/i, '');
    for (const part of body.split(';')) {
      const [k, v] = part.split('=');
      if (!v) continue;
      const key = k.toUpperCase();
      if (key === 'FREQ') out.freq = v.toUpperCase();
      if (key === 'INTERVAL') out.interval = Math.max(1, parseInt(v, 10) || 1);
      if (key === 'COUNT') out.count = Math.max(1, parseInt(v, 10) || 1);
      if (key === 'UNTIL') {
        const m = /^(\d{4})(\d{2})(\d{2})(T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(v);
        if (m) out.until = m[4] ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[5], +m[6], +m[7])) : new Date(+m[1], m[2] - 1, +m[3], 23, 59, 59);
      }
      if (key === 'BYDAY') out.byday = v.split(',').map((d) => DAYS.indexOf(d.replace(/^[+-]?\d+/, '').toUpperCase())).filter((d) => d >= 0);
    }
    return out.freq && ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(out.freq) ? out : null;
  }

  /** Alle Starts einer Serie im Bereich [from, to) – start ist der erste Termin (Date) */
  function between(rule, start, from, to, limit = 1000) {
    const r = parse(rule);
    start = new Date(start);
    if (!r) return start >= from && start < to ? [start] : [];
    const out = [];
    let n = 0;
    const push = (d) => {
      n++;
      if (r.count && n > r.count) return false;
      if (r.until && d > r.until) return false;
      if (d >= to) return false;
      if (d >= from) out.push(d);
      return out.length < limit;
    };
    const h = start.getHours(), mi = start.getMinutes();
    if (r.freq === 'DAILY') {
      for (let i = 0; i < 20000; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * r.interval, h, mi);
        if (!push(d)) break;
      }
    } else if (r.freq === 'WEEKLY') {
      const days = r.byday && r.byday.length ? r.byday.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [start.getDay()];
      const monday = new Date(start.getFullYear(), start.getMonth(), start.getDate() - ((start.getDay() + 6) % 7), h, mi);
      outer: for (let w = 0; w < 5000; w++) {
        for (const wd of days) {
          const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + w * 7 * r.interval + ((wd + 6) % 7), h, mi);
          if (d < start) continue;
          if (!push(d)) break outer;
        }
      }
    } else if (r.freq === 'MONTHLY') {
      for (let i = 0; i < 3000; i++) {
        const d = new Date(start.getFullYear(), start.getMonth() + i * r.interval, start.getDate(), h, mi);
        if (d.getDate() !== start.getDate()) continue; // z.B. 31. im Februar gibt es nicht
        if (!push(d)) break;
      }
    } else if (r.freq === 'YEARLY') {
      for (let i = 0; i < 300; i++) {
        const d = new Date(start.getFullYear() + i * r.interval, start.getMonth(), start.getDate(), h, mi);
        if (d.getMonth() !== start.getMonth()) continue; // 29. Februar
        if (!push(d)) break;
      }
    }
    return out;
  }

  function text(rule) {
    const r = parse(rule);
    if (!r) return '';
    const every = { DAILY: ['täglich', 'Tage'], WEEKLY: ['wöchentlich', 'Wochen'], MONTHLY: ['monatlich', 'Monate'], YEARLY: ['jährlich', 'Jahre'] }[r.freq];
    let t = r.interval > 1 ? `alle ${r.interval} ${every[1]}` : every[0];
    if (r.until) t += ` bis ${r.until.toLocaleDateString('de-DE')}`;
    if (r.count) t += `, ${r.count}×`;
    return t;
  }

  const api = { parse, between, text };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RRule = api;
})(typeof window !== 'undefined' ? window : globalThis);
