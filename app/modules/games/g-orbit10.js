// Orbit 10: Kartenspiel nach dem Prinzip "10 Phasen" (eigene Umsetzung, eigenes Design).
// 108 Karten: 1–12 in 4 Farben (je 2x), 8 Joker, 4 Aussetzen. Wer zuerst Phase 10 schafft, gewinnt.
(() => {
  const COLORS = ['rot', 'blau', 'grün', 'gelb'];
  const PHASES = [
    [['set', 3], ['set', 3]], [['set', 3], ['run', 4]], [['set', 4], ['run', 4]], [['run', 7]], [['run', 8]],
    [['run', 9]], [['set', 4], ['set', 4]], [['color', 7]], [['set', 5], ['set', 2]], [['set', 5], ['set', 3]]
  ];
  const GROUP_TEXT = { set: (n) => `${n} Gleiche`, run: (n) => `Folge aus ${n}`, color: (n) => `${n} einer Farbe` };
  const phaseText = (i) => (PHASES[i - 1] || []).map(([t, n]) => GROUP_TEXT[t](n)).join(' + ');
  const points = (c) => (c.w ? 25 : c.skip ? 15 : c.n >= 10 ? 10 : 5);

  function valid(type, cards, need) {
    if (cards.length < need || cards.some((c) => c.skip)) return false;
    const nat = cards.filter((c) => !c.w);
    if (!nat.length) return false;
    if (type === 'set') return nat.every((c) => c.n === nat[0].n);
    if (type === 'color') return nat.every((c) => c.c === nat[0].c);
    if (type === 'run') {
      if (cards.length > 12) return false;
      const ns = nat.map((c) => c.n);
      if (new Set(ns).size !== ns.length) return false;
      const min = Math.min(...ns), max = Math.max(...ns), len = cards.length;
      return Math.max(1, max - len + 1) <= Math.min(min, 13 - len);
    }
    return false;
  }

  function makeDeck() {
    const d = [];
    let id = 0;
    for (let k = 0; k < 2; k++) for (let c = 0; c < 4; c++) for (let n = 1; n <= 12; n++) d.push({ id: id++, n, c });
    for (let k = 0; k < 8; k++) d.push({ id: id++, w: true });
    for (let k = 0; k < 4; k++) d.push({ id: id++, skip: true });
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  function create(players, io) {
    const ps = players.map((p) => ({ id: p.id, name: p.name, hand: [], phase: 1, laid: false, score: 0, skipped: false }));
    const g = { deck: [], discard: [], table: [], turn: 0, stage: 'draw', dealer: -1, round: 0, msg: '', over: null, between: false };
    const pl = (id) => ps.find((p) => p.id === id);
    const cur = () => ps[g.turn];

    function newRound() {
      g.round++;
      g.between = false;
      g.deck = makeDeck();
      g.table = [];
      for (const p of ps) { p.hand = g.deck.splice(0, 10); p.laid = false; p.skipped = false; }
      g.discard = [g.deck.pop()];
      g.dealer = (g.dealer + 1) % ps.length;
      g.turn = (g.dealer + 1) % ps.length;
      g.stage = 'draw';
      g.msg = `Runde ${g.round} – ${cur().name} beginnt`;
    }

    function drawCard() {
      if (!g.deck.length) {
        const top = g.discard.pop();
        g.deck = g.discard;
        for (let i = g.deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g.deck[i], g.deck[j]] = [g.deck[j], g.deck[i]]; }
        g.discard = [top];
      }
      return g.deck.pop();
    }

    const take = (p, ids) => {
      const cards = ids.map((id) => p.hand.find((c) => c.id === id));
      if (cards.some((c) => !c) || new Set(ids).size !== ids.length) throw new Error('Diese Karten hast du nicht.');
      return cards;
    };
    const removeFromHand = (p, cards) => { p.hand = p.hand.filter((c) => !cards.includes(c)); };

    function act(pid, a) {
      if (g.over) throw new Error('Das Spiel ist vorbei.');
      if (g.between) throw new Error('Die nächste Runde startet gleich.');
      const p = pl(pid);
      if (!p || cur() !== p) throw new Error('Du bist nicht dran.');
      if (a.type === 'draw') {
        if (g.stage !== 'draw') throw new Error('Du hast schon gezogen.');
        if (a.from === 'discard') {
          const top = g.discard[g.discard.length - 1];
          if (!top || top.skip) throw new Error('Eine Aussetzen-Karte kann man nicht aufnehmen.');
          p.hand.push(g.discard.pop());
        } else p.hand.push(drawCard());
        g.stage = 'play';
        return;
      }
      if (g.stage !== 'play') throw new Error('Erst eine Karte ziehen.');
      if (a.type === 'lay') {
        if (p.laid) throw new Error('Deine Phase liegt schon.');
        const need = PHASES[p.phase - 1];
        const groups = (a.groups || []).map((ids) => take(p, ids || []));
        if (groups.length !== need.length) throw new Error('Bitte alle Gruppen der Phase füllen.');
        const all = groups.flat();
        if (new Set(all).size !== all.length) throw new Error('Jede Karte nur einmal.');
        need.forEach(([t, n], i) => { if (!valid(t, groups[i], n)) throw new Error(`Gruppe ${i + 1} passt nicht (${GROUP_TEXT[t](n)}).`); });
        need.forEach(([t, n], i) => g.table.push({ owner: p.id, type: t, need: n, cards: groups[i] }));
        removeFromHand(p, all);
        p.laid = true;
        g.msg = `${p.name} hat Phase ${p.phase} ausgelegt!`;
        if (!p.hand.length) return endRound(p);
        return;
      }
      if (a.type === 'hit') {
        if (!p.laid) throw new Error('Erst die eigene Phase auslegen.');
        const grp = g.table[a.group];
        if (!grp) throw new Error('Unbekannte Gruppe.');
        const [card] = take(p, [a.card]);
        if (!valid(grp.type, [...grp.cards, card], grp.cards.length + 1)) throw new Error('Die Karte passt dort nicht.');
        grp.cards.push(card);
        if (grp.type === 'run') grp.cards.sort((x, y) => (x.w ? 99 : x.n) - (y.w ? 99 : y.n));
        removeFromHand(p, [card]);
        if (!p.hand.length) return endRound(p);
        return;
      }
      if (a.type === 'discard') {
        const [card] = take(p, [a.card]);
        if (card.skip) {
          const target = pl(a.target);
          if (!target || target === p) throw new Error('Wen soll die Aussetzen-Karte treffen?');
          if (target.skipped) throw new Error(`${target.name} setzt schon aus.`);
          target.skipped = true;
          g.msg = `${p.name} lässt ${target.name} aussetzen`;
        }
        removeFromHand(p, [card]);
        g.discard.push(card);
        if (!p.hand.length) return endRound(p);
        nextTurn();
        return;
      }
      throw new Error('Unbekannter Zug');
    }

    function nextTurn() {
      for (let k = 0; k < ps.length; k++) {
        g.turn = (g.turn + 1) % ps.length;
        if (cur().skipped) { cur().skipped = false; g.msg = `${cur().name} setzt aus`; continue; }
        break;
      }
      g.stage = 'draw';
    }

    function endRound(winner) {
      const lines = [];
      for (const p of ps) {
        const pts = p.hand.reduce((s, c) => s + points(c), 0);
        p.score += pts;
        if (p.laid) p.phase++;
        lines.push(`${p.name}: +${pts}${p.laid ? ' ✓' : ''}`);
      }
      g.msg = `${winner.name} ist raus! ${lines.join(' · ')}`;
      const done = ps.filter((p) => p.phase > 10);
      if (done.length) {
        const w = done.sort((a, b) => a.score - b.score)[0];
        g.over = `🏆 ${w.name} schafft als Erstes alle 10 Phasen!`;
        return;
      }
      g.between = true;
      io.after(6000, newRound);
    }

    function leave(pid) {
      const i = ps.findIndex((p) => p.id === pid);
      if (i < 0) return;
      const wasTurn = i === g.turn;
      ps.splice(i, 1);
      if (ps.length < 2) { g.over = `${ps[0] ? ps[0].name : 'Niemand'} bleibt übrig.`; return; }
      if (i < g.turn) g.turn--;
      if (wasTurn) { g.turn = (g.turn - 1 + ps.length) % ps.length; nextTurn(); }
    }

    function view(pid) {
      const me = pl(pid);
      return {
        me: pid,
        hand: me ? me.hand.slice().sort((a, b) => (a.skip ? 200 : a.w ? 100 : a.n * 4 + a.c) - (b.skip ? 200 : b.w ? 100 : b.n * 4 + b.c)) : [],
        players: ps.map((p) => ({ id: p.id, name: p.name, count: p.hand.length, phase: p.phase, laid: p.laid, score: p.score, skipped: p.skipped, phaseText: phaseText(p.phase) })),
        table: g.table.map((t) => ({ owner: t.owner, type: t.type, need: t.need, cards: t.cards })),
        top: g.discard[g.discard.length - 1] || null,
        deck: g.deck.length,
        turn: cur() ? cur().id : null,
        stage: g.stage,
        need: me ? (PHASES[me.phase - 1] || []).map(([t, n]) => ({ t, n, text: GROUP_TEXT[t](n) })) : [],
        laid: me ? me.laid : false,
        msg: g.msg,
        over: g.over,
        round: g.round
      };
    }

    newRound();
    return { act, view, leave };
  }

  // ---------------------------------------------------------------- Anzeige
  let ui = { sel: new Set(), groups: [], round: 0 };
  let sortBy = (() => { try { return localStorage.getItem('orbit10-sort') || 'zahl'; } catch { return 'zahl'; } })();
  const sortKey = (c) => (c.skip ? 900 : c.w ? 800 : sortBy === 'farbe' ? c.c * 20 + c.n : c.n * 4 + c.c);

  function cardEl(c, opts = {}) {
    const el = window.el;
    const e = el('div', `ocard ${c.w ? 'wild' : c.skip ? 'skip' : 'c' + c.c}${opts.sel ? ' sel' : ''}${opts.small ? ' small' : ''}`);
    e.append(el('span', 'on', c.w ? 'J' : c.skip ? '⊘' : String(c.n)));
    e.append(el('span', 'ol', c.w ? 'Joker' : c.skip ? 'Aussetzen' : COLORS[c.c]));
    return e;
  }

  function render(root, v, ctx) {
    const el = window.el;
    if (ui.round !== v.round) ui = { sel: new Set(), groups: v.need.map(() => []), round: v.round };
    const inHand = new Set(v.hand.map((c) => c.id));
    for (const id of [...ui.sel]) if (!inHand.has(id)) ui.sel.delete(id);
    ui.groups = (ui.groups.length === v.need.length ? ui.groups : v.need.map(() => [])).map((g) => g.filter((id) => inHand.has(id)));
    const staged = new Set(ui.groups.flat());
    const myTurn = v.turn === ctx.me && !v.over;
    const rerender = () => render(root, v, ctx);

    root.replaceChildren();
    // Runder Tisch: Mitspieler im Uhrzeigersinn um den Tisch, ich unten
    const table = el('div', 'o10-round');
    const felt = el('div', 'o10-felt');
    table.append(felt);
    const meIdx = Math.max(0, v.players.findIndex((p) => p.id === ctx.me));
    const others = [...v.players.slice(meIdx + 1), ...v.players.slice(0, meIdx)];
    const seat = (p, x, y, mine) => {
      const d = el('div', `o10-seat${p.id === v.turn ? ' turn' : ''}${mine ? ' me' : ''}`);
      d.style.left = `${x}%`;
      d.style.top = `${y}%`;
      const head = el('div', 'o10-name');
      head.append(el('b', '', p.name + (mine ? ' (du)' : '')));
      if (p.skipped) head.append(el('span', 'o10-skip', '⊘ setzt aus'));
      d.append(head);
      if (!mine) {
        const fan = el('div', 'o10-fan');
        const n = Math.min(p.count, 14);
        for (let i = 0; i < n; i++) {
          const b2 = el('div', 'o10-back');
          b2.style.transform = `rotate(${(i - (n - 1) / 2) * 5}deg)`;
          fan.append(b2);
        }
        fan.append(el('span', 'o10-count', String(p.count)));
        d.append(fan);
      }
      const info = el('div', 'o10-info');
      info.append(el('span', `o10-badge${p.laid ? ' done' : ''}`, `Phase ${Math.min(p.phase, 10)}${p.laid ? ' ✓' : ''}`), el('span', 'small', `${p.score} Pkt`));
      d.append(info);
      d.title = `Phase ${Math.min(p.phase, 10)}: ${p.phaseText}`;
      return d;
    };
    others.forEach((p, i) => {
      const ang = Math.PI + ((i + 1) * Math.PI) / (others.length + 1);
      table.append(seat(p, 50 + 44 * Math.cos(ang), 50 + 44 * Math.sin(ang), false));
    });
    const mine = v.players[meIdx];
    if (mine) table.append(seat(mine, 50, 96, true));

    const center = el('div', 'o10-center');
    const piles = el('div', 'piles');
    const deck = el('div', 'ocard back', '');
    deck.append(el('span', 'on', String(v.deck)), el('span', 'ol', 'Stapel'));
    deck.onclick = () => myTurn && v.stage === 'draw' && ctx.act({ type: 'draw', from: 'deck' });
    const disc = v.top ? cardEl(v.top) : el('div', 'ocard empty');
    disc.onclick = () => myTurn && v.stage === 'draw' && ctx.act({ type: 'draw', from: 'discard' });
    if (myTurn && v.stage === 'draw') { deck.classList.add('glow'); disc.classList.add('glow'); }
    piles.append(deck, disc);
    center.append(piles);
    const tbl = el('div', 'o10-table');
    if (!v.table.length) tbl.append(el('div', 'muted small', 'Noch keine Phasen ausgelegt.'));
    v.table.forEach((t, i) => {
      const grp = el('div', 'o10-group');
      grp.append(el('div', 'small muted', `${ctx.name(t.owner)} · ${GROUP_TEXT[t.type](t.need)}`));
      const cs = el('div', 'row-cards');
      for (const c of t.cards) cs.append(cardEl(c, { small: true }));
      grp.append(cs);
      grp.onclick = () => {
        if (!myTurn || v.stage !== 'play' || !v.laid) return;
        if (ui.sel.size !== 1) return ctx.toast('Wähle genau eine Karte zum Anlegen.');
        ctx.act({ type: 'hit', card: [...ui.sel][0], group: i });
        ui.sel.clear();
      };
      if (myTurn && v.laid && v.stage === 'play') grp.classList.add('target');
      tbl.append(grp);
    });
    center.append(tbl);
    felt.append(center);
    root.append(table);

    // Eigene Phase zusammenstellen
    const plan = el('div', 'o10-plan');
    plan.append(el('div', 'small', v.laid ? '✓ Phase liegt – lege Karten bei passenden Gruppen an (Karte wählen, Gruppe anklicken).' : `Deine Phase: ${v.need.map((n) => n.text).join(' + ')}`));
    if (!v.laid) {
      const slots = el('div', 'slots');
      v.need.forEach((n, i) => {
        const s = el('div', 'slot');
        s.append(el('div', 'small muted', `Gruppe ${i + 1}: ${n.text}`));
        const cs = el('div', 'row-cards');
        for (const id of ui.groups[i]) {
          const c = v.hand.find((x) => x.id === id);
          const ce = cardEl(c, { small: true });
          ce.onclick = (e) => { e.stopPropagation(); ui.groups[i] = ui.groups[i].filter((x) => x !== id); rerender(); };
          cs.append(ce);
        }
        s.append(cs);
        s.onclick = () => {
          if (!ui.sel.size) return;
          ui.groups[i].push(...ui.sel);
          ui.sel.clear();
          rerender();
        };
        slots.append(s);
      });
      plan.append(slots);
      const layBtn = el('button', 'btn', 'Phase auslegen');
      layBtn.disabled = !(myTurn && v.stage === 'play');
      layBtn.onclick = () => ctx.act({ type: 'lay', groups: ui.groups });
      plan.append(layBtn);
    }
    root.append(plan);

    const handBar = el('div', 'o10-handbar');
    const sortBtn = el('button', 'btn ghost small', sortBy === 'zahl' ? '↕ Nach Farbe sortieren' : '↕ Nach Zahl sortieren');
    sortBtn.onclick = () => { sortBy = sortBy === 'zahl' ? 'farbe' : 'zahl'; try { localStorage.setItem('orbit10-sort', sortBy); } catch {} rerender(); };
    handBar.append(sortBtn, el('span', 'small muted', 'Tipp: Karten lassen sich auch auf Gruppen oder den Ablagestapel ziehen.'));
    root.append(handBar);
    const hand = el('div', 'o10-hand');
    for (const c of v.hand.slice().sort((a, b) => sortKey(a) - sortKey(b))) {
      if (staged.has(c.id)) continue;
      const ce = cardEl(c, { sel: ui.sel.has(c.id) });
      ce.onclick = () => { if (ui.sel.has(c.id)) ui.sel.delete(c.id); else ui.sel.add(c.id); rerender(); };
      ce.draggable = true;
      ce.addEventListener('dragstart', (e) => {
        const ids = ui.sel.has(c.id) ? [...ui.sel] : [c.id];
        e.dataTransfer.setData('text/plain', JSON.stringify(ids));
        e.dataTransfer.effectAllowed = 'move';
      });
      hand.append(ce);
    }
    root.append(hand);

    const bar = el('div', 'actions');
    bar.append(el('span', 'muted', v.msg));
    if (myTurn && v.stage === 'draw') bar.append(el('b', '', 'Du bist dran: Karte vom Stapel oder Ablagestapel ziehen'));
    if (myTurn && v.stage === 'play') {
      const dis = el('button', 'btn', 'Ausgewählte Karte ablegen');
      dis.onclick = () => discard([...ui.sel]);
      bar.append(dis);
    }
    root.append(bar);

    // Ziehen & Ablegen
    const dropOn = (target, fn) => {
      target.addEventListener('dragover', (e) => { e.preventDefault(); target.classList.add('dropping'); });
      target.addEventListener('dragleave', () => target.classList.remove('dropping'));
      target.addEventListener('drop', (e) => {
        e.preventDefault();
        target.classList.remove('dropping');
        let ids = [];
        try { ids = JSON.parse(e.dataTransfer.getData('text/plain')); } catch {}
        if (ids.length) fn(ids);
      });
    };
    if (myTurn && v.stage === 'play') dropOn(disc, (ids) => discard(ids));
    root.querySelectorAll('.slot').forEach((slot, i) => dropOn(slot, (ids) => {
      for (const g of ui.groups) for (const id of ids) { const k = g.indexOf(id); if (k >= 0) g.splice(k, 1); }
      ui.groups[i].push(...ids);
      ids.forEach((id) => ui.sel.delete(id));
      rerender();
    }));
    root.querySelectorAll('.o10-group').forEach((grp, i) => dropOn(grp, (ids) => {
      if (!myTurn || v.stage !== 'play' || !v.laid) return ctx.toast('Anlegen geht erst, wenn deine Phase liegt.');
      if (ids.length !== 1) return ctx.toast('Lege eine Karte nach der anderen an.');
      ui.sel.clear();
      ctx.act({ type: 'hit', card: ids[0], group: i });
    }));

    function discard(ids) {
        if (!(myTurn && v.stage === 'play')) return;
        if (ids.length !== 1) return ctx.toast('Wähle genau eine Karte zum Ablegen.');
        const id = ids[0];
        const c = v.hand.find((x) => x.id === id);
        if (c.skip) {
          const others = v.players.filter((p) => p.id !== ctx.me && !p.skipped);
          if (!others.length) return ctx.toast('Niemand kann gerade aussetzen.');
          bar.replaceChildren(el('span', '', 'Wer soll aussetzen?'));
          for (const o of others) {
            const b = el('button', 'btn ghost', o.name);
            b.onclick = () => { ui.sel.clear(); ctx.act({ type: 'discard', card: id, target: o.id }); };
            bar.append(b);
          }
          return;
        }
        ui.sel.clear();
        ctx.act({ type: 'discard', card: id });
    }
  }

  window.GAMES = window.GAMES || {};
  window.GAMES.orbit10 = {
    name: 'Orbit 10', icon: '⑩', group: 'karten', min: 2, max: 6,
    desc: '10 Phasen nacheinander schaffen',
    rules: 'Jede Runde: Karte ziehen, eigene Phase auslegen (z.B. 2× drei Gleiche), danach an ausgelegte Gruppen anlegen, eine Karte abwerfen. Wer seine Hand leer hat, beendet die Runde. Joker ersetzen jede Zahl, Aussetzen lässt einen Mitspieler einmal aussetzen. Wer zuerst Phase 10 schafft, gewinnt.',
    create, render, _test: { valid, PHASES },
    sound(p, v, ctx, play) {
      if (v.round !== p.round) return play('deal');
      if (v.table.length > p.table.length) return play('match');
      if (v.table.reduce((a, t) => a + t.cards.length, 0) > p.table.reduce((a, t) => a + t.cards.length, 0)) return play('flip');
      if (v.hand.length > p.hand.length || v.deck < p.deck) return play('deal');
      if ((v.top && v.top.id) !== (p.top && p.top.id)) play('flip');
    }
  };
})();
