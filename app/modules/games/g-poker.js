// Texas Hold'em (No Limit) mit Spielchips. Gastgeber rechnet alles, jeder sieht nur seine Karten.
(() => {
  const START = 1000;
  const BLINDS = [10, 20];
  const NAMES = ['Höchste Karte', 'Paar', 'Zwei Paare', 'Drilling', 'Straße', 'Flush', 'Full House', 'Vierling', 'Straight Flush'];

  // Bewertung der besten 5 aus 5–7 Karten -> vergleichbares Array [Kategorie, Tiebreaker...]
  function rank5(cards) {
    const rs = cards.map((c) => c.r).sort((a, b) => b - a);
    const flush = cards.every((c) => c.s === cards[0].s);
    let uniq = [...new Set(rs)];
    let straightHigh = 0;
    if (uniq.length === 5) {
      if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
      else if (uniq.join() === '14,5,4,3,2') straightHigh = 5;
    }
    const counts = {};
    for (const r of rs) counts[r] = (counts[r] || 0) + 1;
    const groups = Object.entries(counts).map(([r, n]) => [n, Number(r)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const byGroup = groups.map((g) => g[1]);
    if (straightHigh && flush) return [8, straightHigh];
    if (groups[0][0] === 4) return [7, ...byGroup];
    if (groups[0][0] === 3 && groups[1][0] === 2) return [6, ...byGroup];
    if (flush) return [5, ...rs];
    if (straightHigh) return [4, straightHigh];
    if (groups[0][0] === 3) return [3, ...byGroup];
    if (groups[0][0] === 2 && groups[1][0] === 2) return [2, ...byGroup];
    if (groups[0][0] === 2) return [1, ...byGroup];
    return [0, ...rs];
  }
  const cmp = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    return 0;
  };
  function best(cards) {
    let top = null;
    const n = cards.length;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const r = rank5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
      if (!top || cmp(r, top) > 0) top = r;
    }
    return top;
  }

  function create(players, io) {
    const seats = players.map((p) => ({ id: p.id, name: p.name, chips: START, hole: [], bet: 0, total: 0, folded: false, allin: false, out: false, acted: false, show: false }));
    const g = { seats, dealer: -1, board: [], deck: [], street: '', toAct: -1, bet: 0, minRaise: BLINDS[1], log: [], over: null, result: null, hand: 0 };
    const seat = (id) => seats.find((s) => s.id === id);
    const live = () => seats.filter((s) => !s.out);
    const next = (i, pred) => {
      for (let k = 1; k <= seats.length; k++) {
        const j = (i + k) % seats.length;
        if (pred(seats[j])) return j;
      }
      return -1;
    };
    const canAct = (s) => !s.out && !s.folded && !s.allin;
    const say = (t) => { g.log.push(t); if (g.log.length > 6) g.log.shift(); };

    function put(s, amount) {
      const a = Math.min(amount, s.chips);
      s.chips -= a;
      s.bet += a;
      s.total += a;
      if (s.chips === 0) s.allin = true;
      return a;
    }

    function newHand() {
      if (live().length < 2) return finish();
      g.hand++;
      g.result = null;
      g.board = [];
      g.deck = window.Cards ? window.Cards.deck() : deckNode();
      for (const s of seats) Object.assign(s, { hole: [], bet: 0, total: 0, folded: s.out, allin: false, acted: false, show: false });
      g.dealer = next(g.dealer, (s) => !s.out);
      const heads = live().length === 2;
      const sb = heads ? g.dealer : next(g.dealer, (s) => !s.out);
      const bb = next(sb, (s) => !s.out);
      put(seats[sb], BLINDS[0]);
      put(seats[bb], BLINDS[1]);
      for (let k = 0; k < 2; k++) for (const s of seats) if (!s.out) s.hole.push(g.deck.pop());
      g.bet = BLINDS[1];
      g.minRaise = BLINDS[1];
      g.street = 'preflop';
      say(`Neue Runde – ${seats[g.dealer].name} gibt`);
      g.toAct = next(bb, canAct);
      if (g.toAct < 0 || onlyOneCanAct()) return runOut();
    }

    function onlyOneCanAct() {
      const can = seats.filter(canAct);
      return can.length === 0 || (can.length === 1 && can[0].bet >= g.bet);
    }

    function act(pid, a) {
      if (g.over) throw new Error('Das Spiel ist vorbei.');
      if (g.result) throw new Error('Warte auf die nächste Runde.');
      const s = seat(pid);
      if (!s || seats[g.toAct] !== s) throw new Error('Du bist nicht dran.');
      const toCall = g.bet - s.bet;
      if (a.type === 'fold') { s.folded = true; say(`${s.name} steigt aus`); }
      else if (a.type === 'check') { if (toCall > 0) throw new Error('Du musst mitgehen oder aussteigen.'); say(`${s.name} schiebt`); }
      else if (a.type === 'call') { put(s, toCall); say(`${s.name} geht mit${s.allin ? ' (all-in)' : ''}`); }
      else if (a.type === 'raise' || a.type === 'allin') {
        let to = a.type === 'allin' ? s.bet + s.chips : Math.floor(Number(a.to) || 0);
        const max = s.bet + s.chips;
        if (to > max) to = max;
        if (to <= g.bet) throw new Error('Das ist kein Erhöhen.');
        if (to - g.bet < g.minRaise && to < max) throw new Error(`Mindestens auf ${g.bet + g.minRaise} erhöhen.`);
        const raise = to - g.bet;
        put(s, to - s.bet);
        if (raise >= g.minRaise) { g.minRaise = raise; for (const o of seats) if (o !== s) o.acted = false; }
        g.bet = Math.max(g.bet, s.bet);
        say(`${s.name} erhöht auf ${s.bet}${s.allin ? ' (all-in)' : ''}`);
      } else throw new Error('Unbekannter Zug');
      s.acted = true;
      advance();
    }

    function advance() {
      const inHand = seats.filter((s) => !s.out && !s.folded);
      if (inHand.length === 1) return win([inHand[0]], true);
      const pending = seats.filter((s) => canAct(s) && (!s.acted || s.bet < g.bet));
      if (pending.length) {
        g.toAct = next(g.toAct, (s) => canAct(s) && (!s.acted || s.bet < g.bet));
        return;
      }
      nextStreet();
    }

    function nextStreet() {
      for (const s of seats) { s.bet = 0; s.acted = false; }
      g.bet = 0;
      g.minRaise = BLINDS[1];
      if (g.street === 'river') return showdown();
      const n = g.street === 'preflop' ? 3 : 1;
      for (let i = 0; i < n; i++) g.board.push(g.deck.pop());
      g.street = g.street === 'preflop' ? 'flop' : g.street === 'flop' ? 'turn' : 'river';
      if (onlyOneCanAct()) return runOut();
      g.toAct = next(g.dealer, canAct);
    }

    function runOut() {
      g.toAct = -1;
      for (const s of seats) if (!s.out && !s.folded) s.show = true;
      while (g.board.length < 5) g.board.push(g.deck.pop());
      g.street = 'river';
      showdown();
    }

    function showdown() {
      g.toAct = -1;
      const inHand = seats.filter((s) => !s.out && !s.folded);
      for (const s of inHand) { s.show = true; s.rank = best([...s.hole, ...g.board]); }
      // Töpfe nach Einsatzhöhe (Nebentöpfe bei all-in)
      const levels = [...new Set(seats.filter((s) => s.total > 0).map((s) => s.total))].sort((a, b) => a - b);
      let prev = 0;
      const lines = [];
      const won = new Map();
      for (const lv of levels) {
        const pot = seats.reduce((sum, s) => sum + Math.max(0, Math.min(s.total, lv) - prev), 0);
        const elig = inHand.filter((s) => s.total >= lv);
        prev = lv;
        if (!pot) continue;
        if (!elig.length) { // nur Ausgestiegene haben so viel gesetzt -> an die Besten zurück
          const top = inHand.slice().sort((a, b) => cmp(b.rank, a.rank));
          won.set(top[0], (won.get(top[0]) || 0) + pot);
          continue;
        }
        let bestR = null;
        for (const s of elig) if (!bestR || cmp(s.rank, bestR) > 0) bestR = s.rank;
        const winners = elig.filter((s) => cmp(s.rank, bestR) === 0);
        const share = Math.floor(pot / winners.length);
        winners.forEach((w, i) => won.set(w, (won.get(w) || 0) + share + (i === 0 ? pot - share * winners.length : 0)));
      }
      for (const [s, amt] of won) {
        s.chips += amt;
        lines.push(`${s.name} gewinnt ${amt} mit ${NAMES[s.rank[0]]}`);
      }
      endHand(lines.join(' · '));
    }

    function win(ws, folded) {
      const pot = seats.reduce((a, s) => a + s.total, 0);
      ws[0].chips += pot;
      endHand(`${ws[0].name} gewinnt ${pot}${folded ? ' (alle anderen ausgestiegen)' : ''}`);
    }

    function endHand(text) {
      g.toAct = -1;
      g.result = text;
      say(text);
      for (const s of seats) if (!s.out && s.chips === 0) { s.out = true; say(`${s.name} ist raus`); }
      if (live().length < 2) return finish();
      io.after(5000, newHand);
    }

    function finish() {
      const w = seats.slice().sort((a, b) => b.chips - a.chips)[0];
      g.over = `🏆 ${w.name} gewinnt alle Chips!`;
      g.toAct = -1;
    }

    function leave(pid) {
      const s = seat(pid);
      if (!s) return;
      s.folded = true;
      s.out = true;
      say(`${s.name} hat den Tisch verlassen`);
      if (g.result || g.over) return;
      if (seats[g.toAct] === s) advance();
      else if (seats.filter((x) => !x.out && !x.folded).length === 1) advance();
    }

    function view(pid) {
      const me = seat(pid);
      const pot = seats.reduce((a, s) => a + s.total, 0);
      const myTurn = me && seats[g.toAct] === me;
      return {
        board: g.board,
        pot,
        street: g.street,
        log: g.log,
        result: g.result,
        over: g.over,
        hand: g.hand,
        dealer: seats[g.dealer] ? seats[g.dealer].id : null,
        toAct: g.toAct >= 0 ? seats[g.toAct].id : null,
        seats: seats.map((s) => ({
          id: s.id, name: s.name, chips: s.chips, bet: s.bet, folded: s.folded, allin: s.allin, out: s.out,
          cards: s.id === pid || s.show ? s.hole : s.hole.map(() => null),
          rank: s.show && s.rank ? NAMES[s.rank[0]] : null
        })),
        options: myTurn ? {
          toCall: Math.min(g.bet - me.bet, me.chips),
          minRaiseTo: Math.min(g.bet + g.minRaise, me.bet + me.chips),
          maxRaiseTo: me.bet + me.chips,
          canRaise: me.chips > g.bet - me.bet
        } : null
      };
    }

    newHand();
    return { act, view, leave };
  }

  function deckNode() { // für Tests ohne Fenster
    const d = [];
    for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
    return d.sort(() => Math.random() - 0.5);
  }

  // ---------------------------------------------------------------- Anzeige
  function render(root, v, ctx) {
    const el = window.el;
    root.replaceChildren();
    const table = el('div', 'felt poker');
    const center = el('div', 'center');
    const board = el('div', 'cards');
    for (let i = 0; i < 5; i++) board.append(window.Cards.card(v.board[i] || null, { small: false }));
    for (let i = v.board.length; i < 5; i++) board.children[i].classList.add('empty');
    center.append(el('div', 'pot', `Pot: ${v.pot}`), board, el('div', 'result', v.result || ''));
    table.append(center);
    const seatsBox = el('div', 'seats');
    for (const s of v.seats) {
      const d = el('div', `seat${s.id === v.toAct ? ' turn' : ''}${s.folded ? ' folded' : ''}${s.out ? ' out' : ''}${s.id === ctx.me ? ' me' : ''}`);
      const head = el('div', 'sname', s.name + (s.id === v.dealer ? ' 🅓' : ''));
      const cards = el('div', 'cards');
      for (const c of s.cards) cards.append(window.Cards.card(c, { small: true }));
      d.append(head, cards, el('div', 'chips', `${s.chips} Chips${s.allin ? ' · all-in' : ''}`));
      if (s.bet) d.append(el('div', 'bet', `Einsatz ${s.bet}`));
      if (s.rank) d.append(el('div', 'rank', s.rank));
      seatsBox.append(d);
    }
    table.append(seatsBox);
    root.append(table);

    const bar = el('div', 'actions');
    const o = v.options;
    if (o) {
      const b = (label, a, cls = 'btn') => { const x = el('button', cls, label); x.onclick = () => ctx.act(a); bar.append(x); return x; };
      b('Aussteigen', { type: 'fold' }, 'btn ghost');
      if (o.toCall > 0) b(`Mitgehen ${o.toCall}`, { type: 'call' });
      else b('Schieben', { type: 'check' });
      if (o.canRaise) {
        const r = el('input');
        r.type = 'range';
        r.min = o.minRaiseTo;
        r.max = o.maxRaiseTo;
        r.step = 10;
        r.value = o.minRaiseTo;
        const lbl = el('span', 'rlabel', String(o.minRaiseTo));
        r.oninput = () => (lbl.textContent = r.value);
        bar.append(r, lbl);
        const rb = el('button', 'btn', 'Erhöhen');
        rb.onclick = () => ctx.act({ type: 'raise', to: Number(r.value) });
        bar.append(rb);
        b('All-in', { type: 'allin' }, 'btn danger');
      }
    } else if (!v.over) {
      bar.append(el('span', 'muted', v.result ? 'Nächste Runde gleich …' : `${ctx.name(v.toAct)} ist dran …`));
    }
    root.append(bar);
    const log = el('div', 'log small muted');
    log.textContent = v.log.slice(-3).join(' · ');
    root.append(log);
  }

  window.GAMES = window.GAMES || {};
  window.GAMES.poker = {
    name: 'Poker', icon: '♠\uFE0E', group: 'karten', min: 2, max: 8,
    desc: "Texas Hold'em mit Spielchips",
    rules: "Texas Hold'em: Jeder startet mit 1000 Chips, Blinds 10/20. Wer am Ende alle Chips hat, gewinnt.",
    create, render, _test: { best, cmp, rank5 },
    sound(p, v, ctx, play) {
      if (v.hand !== p.hand) return play('deal');
      if (v.board.length > p.board.length) play('deal');
      else if (v.pot > p.pot) play('chip');
      if (v.result && !p.result) play(v.result.includes(ctx.name(ctx.me) + ' gewinnt') ? 'correct' : 'chip');
    }
  };
})();
