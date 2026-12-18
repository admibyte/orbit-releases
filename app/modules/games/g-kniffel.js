// Kniffel für 1–6 Spieler: 13 Felder, je Zug bis zu 3 Würfe, Würfel halten.
(() => {
  const CATS = [
    ['ones', 'Einser'], ['twos', 'Zweier'], ['threes', 'Dreier'], ['fours', 'Vierer'], ['fives', 'Fünfer'], ['sixes', 'Sechser'],
    ['three', 'Dreierpasch'], ['four', 'Viererpasch'], ['full', 'Full House'], ['small', 'Kleine Straße'], ['large', 'Große Straße'],
    ['kniffel', 'Kniffel'], ['chance', 'Chance']
  ];
  function score(cat, d) {
    const cnt = [0, 0, 0, 0, 0, 0, 0];
    for (const x of d) cnt[x]++;
    const sum = d.reduce((a, b) => a + b, 0);
    const has = (n) => cnt.some((c) => c >= n);
    const run = (len) => {
      let best = 0, cur = 0;
      for (let i = 1; i <= 6; i++) { cur = cnt[i] ? cur + 1 : 0; best = Math.max(best, cur); }
      return best >= len;
    };
    const upper = { ones: 1, twos: 2, threes: 3, fours: 4, fives: 5, sixes: 6 };
    if (upper[cat]) return cnt[upper[cat]] * upper[cat];
    if (cat === 'three') return has(3) ? sum : 0;
    if (cat === 'four') return has(4) ? sum : 0;
    if (cat === 'full') return cnt.includes(3) && cnt.includes(2) ? 25 : has(5) ? 25 : 0;
    if (cat === 'small') return run(4) ? 30 : 0;
    if (cat === 'large') return run(5) ? 40 : 0;
    if (cat === 'kniffel') return has(5) ? 50 : 0;
    if (cat === 'chance') return sum;
    return 0;
  }
  const totals = (sheet) => {
    const up = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'].reduce((a, k) => a + (sheet[k] || 0), 0);
    const bonus = up >= 63 ? 35 : 0;
    const low = CATS.slice(6).reduce((a, [k]) => a + (sheet[k] || 0), 0);
    return { up, bonus, total: up + bonus + low };
  };

  window.GAMES = window.GAMES || {};
  window.GAMES.kniffel = {
    name: 'Kniffel', icon: '⚄\uFE0E', group: 'duell', min: 1, max: 6, desc: 'Würfeln, halten, eintragen',
    rules: 'Pro Zug bis zu 3 Würfe – klicke Würfel an, um sie zu halten. Dann ein Feld eintragen. Oben 63+ Punkte geben 35 Bonus.',
    create(players) {
      const ps = players.map((p) => ({ id: p.id, name: p.name, sheet: {} }));
      const g = { turn: 0, dice: [1, 1, 1, 1, 1], held: [false, false, false, false, false], rolls: 0, over: null, msg: '' };
      const cur = () => ps[g.turn];
      return {
        act(pid, a) {
          if (g.over) throw new Error('Das Spiel ist vorbei.');
          if (cur().id !== pid) throw new Error('Du bist nicht dran.');
          if (a.type === 'roll') {
            if (g.rolls >= 3) throw new Error('Drei Würfe sind vorbei – trag etwas ein.');
            g.dice = g.dice.map((d, i) => (g.held[i] && g.rolls ? d : 1 + Math.floor(Math.random() * 6)));
            g.rolls++;
          } else if (a.type === 'hold') {
            if (!g.rolls) throw new Error('Erst würfeln.');
            g.held[a.i] = !g.held[a.i];
          } else if (a.type === 'score') {
            if (!g.rolls) throw new Error('Erst würfeln.');
            const p = cur();
            if (!CATS.some(([k]) => k === a.cat) || p.sheet[a.cat] !== undefined) throw new Error('Dieses Feld ist schon belegt.');
            p.sheet[a.cat] = score(a.cat, g.dice);
            g.msg = `${p.name}: ${CATS.find(([k]) => k === a.cat)[1]} = ${p.sheet[a.cat]}`;
            g.turn = (g.turn + 1) % ps.length;
            g.rolls = 0;
            g.held = [false, false, false, false, false];
            if (ps.every((x) => Object.keys(x.sheet).length === 13)) {
              const w = ps.slice().sort((x, y) => totals(y.sheet).total - totals(x.sheet).total)[0];
              g.over = `🏆 ${w.name} gewinnt mit ${totals(w.sheet).total} Punkten!`;
            }
          } else throw new Error('Unbekannter Zug');
        },
        leave(pid) {
          const i = ps.findIndex((p) => p.id === pid);
          if (i < 0) return;
          ps.splice(i, 1);
          if (!ps.length) return;
          if (i < g.turn) g.turn--;
          g.turn %= ps.length;
        },
        view: () => ({
          dice: g.dice, held: g.held, rolls: g.rolls, turn: cur() ? cur().id : null, over: g.over, msg: g.msg,
          players: ps.map((p) => ({ id: p.id, name: p.name, sheet: p.sheet, ...totals(p.sheet) })),
          preview: g.rolls ? Object.fromEntries(CATS.map(([k]) => [k, score(k, g.dice)])) : null
        })
      };
    },
    render(root, v, ctx) {
      const el = window.el;
      root.replaceChildren();
      const myTurn = v.turn === ctx.me && !v.over;
      const top = el('div', 'kn-top');
      const dice = el('div', 'dice');
      v.dice.forEach((d, i) => {
        const x = el('div', `die${v.held[i] ? ' held' : ''}${v.rolls ? '' : ' blank'}`);
        for (let k = 0; k < 9; k++) x.append(el('span', `pip p${k}`));
        x.dataset.v = v.rolls ? d : 0;
        x.onclick = () => myTurn && ctx.act({ type: 'hold', i });
        dice.append(x);
      });
      const roll = el('button', 'btn', v.rolls ? `Nochmal würfeln (${3 - v.rolls} übrig)` : 'Würfeln');
      roll.disabled = !myTurn || v.rolls >= 3;
      roll.onclick = () => ctx.act({ type: 'roll' });
      top.append(dice, roll, el('span', 'muted', v.over ? '' : myTurn ? (v.rolls ? 'Würfel anklicken zum Halten, dann Feld wählen' : '') : `${ctx.name(v.turn)} ist dran …`));
      root.append(top);
      const t = el('table', 'sheet');
      const hr = el('tr');
      hr.append(el('th', '', ''));
      for (const p of v.players) hr.append(el('th', p.id === v.turn ? 'turn' : '', p.name));
      t.append(hr);
      const row = (label, fn, cls = '') => {
        const tr = el('tr', cls);
        tr.append(el('td', 'lbl', label));
        for (const p of v.players) tr.append(fn(p));
        t.append(tr);
      };
      CATS.forEach(([k, label], idx) => {
        row(label, (p) => {
          const td = el('td', '');
          if (p.sheet[k] !== undefined) td.textContent = p.sheet[k];
          else if (p.id === ctx.me && myTurn && v.preview) {
            td.className = 'pick';
            td.textContent = v.preview[k];
            td.onclick = () => ctx.act({ type: 'score', cat: k });
          }
          return td;
        });
        if (idx === 5) {
          row('Summe oben', (p) => el('td', 'sum', String(p.up)), 'sumrow');
          row('Bonus (ab 63)', (p) => el('td', 'sum', p.bonus ? '35' : '–'), 'sumrow');
        }
      });
      row('Gesamt', (p) => el('td', 'sum total', String(p.total)), 'sumrow');
      root.append(t);
      if (v.msg) root.append(el('div', 'muted small center-text', v.msg));
    },
    _test: { score },
    sound(p, v, ctx, play) {
      if (v.rolls > p.rolls) return play('dice');
      if (v.held.join() !== p.held.join()) return play('click');
      const sum = (x) => x.players.reduce((a, q) => a + Object.keys(q.sheet).length, 0);
      if (sum(v) > sum(p)) play('score');
    }
  };
})();
