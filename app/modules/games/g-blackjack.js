// Blackjack: alle spielen gleichzeitig gegen den Geber (Computer). Geber zieht bis 17.
(() => {
  const START = 1000;
  const value = (cards) => {
    let v = 0, aces = 0;
    for (const c of cards) { if (c.r === 14) { aces++; v += 11; } else v += Math.min(10, c.r); }
    while (v > 21 && aces) { v -= 10; aces--; }
    return v;
  };
  const isBJ = (cards) => cards.length === 2 && value(cards) === 21;

  const tenVal = (c) => (c.r === 14 ? 11 : Math.min(10, c.r));

  function create(players, io) {
    // Jeder Platz hat eine oder (nach Teilen) mehrere Hände: { cards, bet, state: 'play'|'done', result, split }
    const seats = players.map((p) => ({ id: p.id, name: p.name, chips: START, state: 'bet', hands: [], cur: 0, bet: 0 }));
    const g = { phase: 'bet', dealer: [], shoe: newShoe(), msg: 'Setzt eure Einsätze', round: 0 };
    const seat = (id) => seats.find((s) => s.id === id);
    function newShoe() { return window.Cards ? window.Cards.deck(6) : []; }
    const draw = () => { if (g.shoe.length < 60) g.shoe = newShoe(); return g.shoe.pop(); };
    const playing = (s) => s.hands.some((h) => h.state === 'play');
    const committed = (s) => s.hands.reduce((a, h) => a + h.bet, 0);

    function nextHand(s) {
      while (s.cur < s.hands.length && s.hands[s.cur].state !== 'play') s.cur++;
      if (s.cur < s.hands.length) {
        const h = s.hands[s.cur];
        if (h.cards.length === 1) { h.cards.push(draw()); if (value(h.cards) === 21 || h.aces) { h.state = 'done'; s.cur++; return nextHand(s); } }
      }
    }

    function act(pid, a) {
      const s = seat(pid);
      if (!s) throw new Error('Du sitzt nicht am Tisch.');
      if (a.type === 'rebuy') { if (s.chips >= 10 || g.phase !== 'bet') throw new Error('Nachkaufen geht nur ohne Chips.'); s.chips = START; return; }
      if (g.phase === 'bet') {
        if (a.type !== 'bet') throw new Error('Erst den Einsatz wählen.');
        const amt = Math.floor(Number(a.amount));
        if (!(amt >= 10) || amt > s.chips) throw new Error('Ungültiger Einsatz.');
        s.bet = amt;
        s.state = 'ready';
        if (seats.every((x) => x.state === 'ready' || x.chips < 10)) deal();
        return;
      }
      const h = s.hands[s.cur];
      if (g.phase !== 'play' || !h || h.state !== 'play') throw new Error('Du bist gerade nicht dran.');
      if (a.type === 'hit') {
        h.cards.push(draw());
        const v = value(h.cards);
        if (v > 21) { h.state = 'done'; h.result = 'Überkauft'; }
        else if (v === 21) h.state = 'done';
      } else if (a.type === 'stand') h.state = 'done';
      else if (a.type === 'double') {
        if (h.cards.length !== 2 || s.chips - committed(s) < h.bet) throw new Error('Verdoppeln geht nur mit den ersten zwei Karten und genug Chips.');
        h.bet *= 2;
        h.cards.push(draw());
        h.state = 'done';
        if (value(h.cards) > 21) h.result = 'Überkauft';
      } else if (a.type === 'split') {
        if (h.cards.length !== 2 || tenVal(h.cards[0]) !== tenVal(h.cards[1])) throw new Error('Teilen geht nur mit zwei gleichwertigen Karten.');
        if (s.hands.length >= 4) throw new Error('Höchstens 4 Hände.');
        if (s.chips - committed(s) < h.bet) throw new Error('Nicht genug Chips zum Teilen.');
        const aces = h.cards[0].r === 14;
        const second = { cards: [h.cards.pop()], bet: h.bet, state: 'play', result: '', split: true, aces };
        h.split = true;
        h.aces = aces;
        s.hands.splice(s.cur + 1, 0, second);
        h.cards.push(draw());
        if (aces || value(h.cards) === 21) h.state = 'done'; // geteilte Asse bekommen nur eine Karte
      } else throw new Error('Unbekannter Zug');
      if (h.state === 'done') { s.cur++; nextHand(s); }
      if (seats.every((x) => !playing(x))) dealerTurn();
    }

    function deal() {
      g.round++;
      g.phase = 'play';
      g.dealer = [draw(), draw()];
      for (const s of seats) {
        s.hands = [];
        s.cur = 0;
        if (s.state !== 'ready') { s.state = 'sit'; continue; }
        const cards = [draw(), draw()];
        const bj = isBJ(cards);
        s.hands = [{ cards, bet: s.bet, state: bj ? 'done' : 'play', result: bj ? 'Blackjack!' : '', split: false }];
        s.state = 'play';
      }
      g.msg = 'Karte oder Stehen?';
      if (isBJ(g.dealer) || seats.every((x) => !playing(x))) dealerTurn();
    }

    function dealerTurn() {
      g.phase = 'dealer';
      for (const s of seats) for (const h of s.hands) if (h.state === 'play') h.state = 'done';
      const hands = seats.flatMap((s) => s.hands);
      const anyAlive = hands.some((h) => value(h.cards) <= 21 && !(isBJ(h.cards) && !h.split && !isBJ(g.dealer)));
      if (anyAlive) while (value(g.dealer) < 17) g.dealer.push(draw());
      const d = value(g.dealer);
      const dBJ = isBJ(g.dealer);
      for (const s of seats) {
        for (const h of s.hands) {
          const v = value(h.cards);
          const bj = isBJ(h.cards) && !h.split;
          let delta;
          if (v > 21) { delta = -h.bet; h.result = `Überkauft −${h.bet}`; }
          else if (bj && !dBJ) { delta = Math.floor(h.bet * 1.5); h.result = `Blackjack! +${delta}`; }
          else if (dBJ && !bj) { delta = -h.bet; h.result = `Geber hat Blackjack −${h.bet}`; }
          else if (d > 21 || v > d) { delta = h.bet; h.result = `Gewonnen +${h.bet}`; }
          else if (v === d) { delta = 0; h.result = 'Unentschieden'; }
          else { delta = -h.bet; h.result = `Verloren −${h.bet}`; }
          s.chips += delta;
        }
      }
      g.phase = 'result';
      g.msg = d > 21 ? `Geber überkauft (${d})` : `Geber hat ${dBJ ? 'Blackjack' : d}`;
      io.after(4500, () => {
        g.phase = 'bet';
        g.dealer = [];
        g.msg = 'Setzt eure Einsätze';
        for (const s of seats) { s.state = 'bet'; s.hands = []; s.cur = 0; s.bet = 0; }
      });
    }

    function leave(pid) {
      const i = seats.findIndex((s) => s.id === pid);
      if (i < 0) return;
      seats.splice(i, 1);
      if (!seats.length) return;
      if (g.phase === 'bet' && seats.every((x) => x.state === 'ready' || x.chips < 10)) deal();
      else if (g.phase === 'play' && seats.every((x) => !playing(x))) dealerTurn();
    }

    function view(pid) {
      const hide = g.phase === 'play';
      return {
        phase: g.phase, msg: g.msg,
        dealer: hide ? [g.dealer[0], null] : g.dealer,
        dealerValue: hide ? null : value(g.dealer),
        seats: seats.map((s) => ({
          id: s.id, name: s.name, chips: s.chips, bet: s.bet, state: s.state, cur: s.cur,
          hands: s.hands.map((h, i) => ({ cards: h.cards, bet: h.bet, value: value(h.cards), state: h.state, result: h.result, active: g.phase === 'play' && i === s.cur && h.state === 'play' })),
          // für einfache Anzeigen/Töne
          cards: s.hands.flatMap((h) => h.cards),
          value: s.hands[0] ? value(s.hands[0].cards) : null,
          result: s.hands.map((h) => h.result).filter(Boolean).join(' · ')
        })),
        me: pid
      };
    }
    return { act, view, leave };
  }

  function render(root, v, ctx) {
    const el = window.el;
    root.replaceChildren();
    const t = el('div', 'felt bj');
    const dealer = el('div', 'dealer');
    dealer.append(el('div', 'sname', 'Geber' + (v.dealerValue !== null ? ` · ${v.dealerValue}` : '')));
    const dc = el('div', 'cards');
    for (const c of v.dealer) dc.append(window.Cards.card(c));
    dealer.append(dc, el('div', 'result', v.msg));
    t.append(dealer);
    const box = el('div', 'seats');
    for (const s of v.seats) {
      const d = el('div', `seat${s.id === ctx.me ? ' me' : ''}${s.hands.some((h) => h.active) ? ' turn' : ''}`);
      d.append(el('div', 'sname', s.name));
      const hs = el('div', 'bjhands');
      for (const h of s.hands) {
        const hd = el('div', `bjhand${h.active ? ' active' : ''}`);
        const cs = el('div', 'cards');
        for (const c of h.cards) cs.append(window.Cards.card(c, { small: true }));
        hd.append(cs, el('div', 'small', `${h.value}${s.hands.length > 1 ? ` · ${h.bet}` : ''}`));
        if (h.result) hd.append(el('div', 'rank', h.result));
        hs.append(hd);
      }
      d.append(hs, el('div', 'chips', `${s.chips} Chips${s.bet ? ` · Einsatz ${s.bet}` : ''}`));
      if (v.phase === 'bet') d.append(el('div', 'muted small', s.state === 'ready' ? 'bereit ✓' : 'wählt Einsatz …'));
      box.append(d);
    }
    t.append(box);
    root.append(t);
    const me = v.seats.find((s) => s.id === ctx.me);
    const bar = el('div', 'actions');
    const b = (label, a, cls = 'btn') => { const x = el('button', cls, label); x.onclick = () => ctx.act(a); bar.append(x); return x; };
    const hand = me && me.hands.find((h) => h.active);
    if (me && v.phase === 'bet' && me.state === 'bet') {
      if (me.chips < 10) b('Nachkaufen (1000 Chips)', { type: 'rebuy' });
      else {
        bar.append(el('span', 'muted', 'Einsatz:'));
        for (const amt of [10, 25, 50, 100, 250, 500]) if (amt <= me.chips) b(String(amt), { type: 'bet', amount: amt }, 'btn ghost chip');
        b(`Alles (${me.chips})`, { type: 'bet', amount: me.chips }, 'btn ghost chip');
      }
    } else if (hand) {
      const free = me.chips - me.hands.reduce((a, h) => a + h.bet, 0);
      if (me.hands.length > 1) bar.append(el('span', 'muted', `Hand ${me.hands.indexOf(hand) + 1} von ${me.hands.length}:`));
      b('Karte', { type: 'hit' });
      b('Stehen', { type: 'stand' }, 'btn ghost');
      if (hand.cards.length === 2 && free >= hand.bet) b('Verdoppeln', { type: 'double' }, 'btn ghost');
      const tv = (c) => (c.r === 14 ? 11 : Math.min(10, c.r));
      if (hand.cards.length === 2 && tv(hand.cards[0]) === tv(hand.cards[1]) && free >= hand.bet && me.hands.length < 4) b('Teilen', { type: 'split' }, 'btn ghost');
    } else bar.append(el('span', 'muted', v.phase === 'bet' ? 'Warte auf die anderen …' : v.phase === 'play' ? 'Die anderen sind noch dran …' : ''));
    root.append(bar);
  }

  window.GAMES = window.GAMES || {};
  window.GAMES.blackjack = {
    name: 'Blackjack', icon: '♥\uFE0E', group: 'karten', min: 1, max: 6,
    desc: 'Gemeinsam gegen den Geber',
    rules: 'Komm näher an 21 als der Geber, ohne drüber zu gehen. Blackjack zahlt 3:2, der Geber zieht bis 17. Zwei gleichwertige Karten darfst du teilen. Jeder startet mit 1000 Chips.',
    create, render, _test: { value },
    sound(p, v, ctx, play) {
      const n = (x) => x.dealer.filter(Boolean).length + x.seats.reduce((a, s) => a + s.cards.length, 0);
      if (n(v) > n(p)) play('deal');
      const me = v.seats.find((s) => s.id === ctx.me), pm = p.seats.find((s) => s.id === ctx.me);
      if (me && pm && me.bet !== pm.bet && v.phase === 'bet') play('chip');
      if (me && me.result && (!pm || me.result !== pm.result) && v.phase === 'result') play(/Gewonnen|Blackjack/.test(me.result) ? 'correct' : /Unentschieden/.test(me.result) && !/Verloren|Überkauft/.test(me.result) ? 'score' : 'lose');
    }
  };
})();
