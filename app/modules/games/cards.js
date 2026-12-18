// Spielkarten: Deck, Mischen, Darstellung. Karte = { r: 2..14, s: 0..3 } (Pik, Herz, Karo, Kreuz)
window.GAMES = window.GAMES || {};
window.Cards = (() => {
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = { 11: 'B', 12: 'D', 13: 'K', 14: 'A' };
  const label = (r) => RANKS[r] || String(r);
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function deck(n = 1) {
    const d = [];
    for (let k = 0; k < n; k++) for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
    return shuffle(d);
  }
  // Darstellung (im Fenster)
  function card(c, opts = {}) {
    const e = document.createElement('div');
    if (!c) { e.className = 'card back' + (opts.small ? ' small' : ''); return e; }
    e.className = `card ${c.s === 1 || c.s === 2 ? 'red' : 'black'}${opts.small ? ' small' : ''}${opts.hl ? ' hl' : ''}`;
    const tl = document.createElement('span');
    tl.className = 'c-tl';
    tl.textContent = label(c.r) + SUITS[c.s];
    const mid = document.createElement('span');
    mid.className = 'c-mid';
    mid.textContent = SUITS[c.s];
    e.append(tl, mid);
    return e;
  }
  const text = (c) => label(c.r) + SUITS[c.s];
  return { deck, shuffle, card, text, SUITS, label };
})();
