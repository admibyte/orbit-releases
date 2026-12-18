// Duelle: Vier gewinnt, Schiffe versenken, Memory, Reaktions-Duell
(() => {
  const G = (window.GAMES = window.GAMES || {});
  const el = (...a) => window.el(...a);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ================================================================ Vier gewinnt
  G.connect4 = {
    name: 'Vier gewinnt', icon: '●', group: 'duell', min: 2, max: 2, desc: 'Vier in einer Reihe',
    create(players) {
      const W = 7, H = 6;
      const g = { grid: Array(W * H).fill(-1), turn: 0, over: null, last: -1, line: [] };
      const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? -2 : g.grid[y * W + x]);
      function check(x, y, p) {
        for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
          const line = [[x, y]];
          for (const s of [1, -1]) for (let k = 1; at(x + dx * k * s, y + dy * k * s) === p; k++) line.push([x + dx * k * s, y + dy * k * s]);
          if (line.length >= 4) return line.map(([a, b]) => b * W + a);
        }
        return null;
      }
      return {
        act(pid, a) {
          if (g.over) throw new Error('Das Spiel ist vorbei.');
          const p = players.findIndex((x) => x.id === pid);
          if (p !== g.turn) throw new Error('Du bist nicht dran.');
          const x = Math.floor(a.col);
          let y = H - 1;
          while (y >= 0 && at(x, y) !== -1) y--;
          if (x < 0 || x >= W || y < 0) throw new Error('Diese Spalte ist voll.');
          g.grid[y * W + x] = p;
          g.last = y * W + x;
          const line = check(x, y, p);
          if (line) { g.line = line; g.over = `🏆 ${players[p].name} gewinnt!`; }
          else if (g.grid.every((c) => c !== -1)) g.over = 'Unentschieden!';
          else g.turn = 1 - g.turn;
        },
        leave(pid) { if (!g.over) g.over = `${players.find((p) => p.id !== pid).name} gewinnt (Gegner weg).`; },
        view: () => ({ grid: g.grid, turn: players[g.turn].id, over: g.over, last: g.last, line: g.line, names: players.map((p) => p.name) })
      };
    },
    sound(p, v, ctx, play) { if (v.last !== p.last) play('drop'); },
    render(root, v, ctx) {
      root.replaceChildren();
      const info = el('div', 'actions');
      info.append(el('span', '', v.over ? '' : v.turn === ctx.me ? 'Du bist dran – klicke eine Spalte' : `${ctx.name(v.turn)} ist dran …`));
      const legend = el('span', 'small muted', '');
      legend.append(el('span', 'disc p0 mini'), document.createTextNode(` ${v.names[0]}   `), el('span', 'disc p1 mini'), document.createTextNode(` ${v.names[1]}`));
      info.append(legend);
      const board = el('div', 'c4');
      for (let x = 0; x < 7; x++) {
        const col = el('div', 'c4col');
        for (let y = 0; y < 6; y++) {
          const i = y * 7 + x;
          const cell = el('div', 'c4cell');
          if (v.grid[i] >= 0) cell.append(el('span', `disc p${v.grid[i]}${i === v.last ? ' drop' : ''}${v.line.includes(i) ? ' win' : ''}`));
          col.append(cell);
        }
        col.onclick = () => ctx.act({ col: x });
        board.append(col);
      }
      root.append(board, info);
    }
  };

  // ================================================================ Schiffe versenken
  const FLEET = [5, 4, 3, 3, 2];
  function placeFleet() {
    const occ = Array(100).fill(-1);
    FLEET.forEach((len, ship) => {
      for (;;) {
        const hor = Math.random() < 0.5;
        const x = Math.floor(Math.random() * (hor ? 11 - len : 10));
        const y = Math.floor(Math.random() * (hor ? 10 : 11 - len));
        const cells = Array.from({ length: len }, (_, k) => (y + (hor ? 0 : k)) * 10 + x + (hor ? k : 0));
        const free = cells.every((c) => {
          const cx = c % 10, cy = Math.floor(c / 10);
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx, ny = cy + dy;
            if (nx >= 0 && ny >= 0 && nx < 10 && ny < 10 && occ[ny * 10 + nx] !== -1) return false;
          }
          return true;
        });
        if (free) { cells.forEach((c) => (occ[c] = ship)); return; }
      }
    });
    return occ;
  }
  G.ships = {
    name: 'Schiffe versenken', icon: '⚓\uFE0E', group: 'duell', min: 2, max: 2, desc: 'Finde die Flotte des Gegners',
    rules: 'Jeder hat 5 Schiffe (5, 4, 3, 3, 2 Felder). Abwechselnd schießen – bei Treffer darfst du nochmal. Wer zuerst alle Schiffe versenkt, gewinnt.',
    create(players) {
      const b = players.map(() => ({ occ: placeFleet(), shots: Array(100).fill(0), ready: false }));
      const g = { phase: 'place', turn: 0, over: null, msg: '' };
      const sunk = (board, ship) => board.occ.every((s, i) => s !== ship || board.shots[i]);
      return {
        act(pid, a) {
          const p = players.findIndex((x) => x.id === pid);
          if (p < 0) throw new Error('Du spielst nicht mit.');
          if (g.phase === 'place') {
            if (b[p].ready) throw new Error('Du bist schon bereit.');
            if (a.type === 'shuffle') { b[p].occ = placeFleet(); return; }
            if (a.type === 'ready') { b[p].ready = true; if (b.every((x) => x.ready)) { g.phase = 'fire'; g.msg = `${players[0].name} beginnt`; } return; }
            throw new Error('Erst die Flotte bestätigen.');
          }
          if (g.over) throw new Error('Das Spiel ist vorbei.');
          if (p !== g.turn) throw new Error('Du bist nicht dran.');
          const t = b[1 - p];
          const i = Math.floor(a.cell);
          if (!(i >= 0 && i < 100) || t.shots[i]) throw new Error('Da hast du schon hingeschossen.');
          t.shots[i] = 1;
          const ship = t.occ[i];
          if (ship < 0) { g.msg = `${players[p].name}: Wasser`; g.turn = 1 - p; return; }
          if (sunk(t, ship)) {
            g.msg = `${players[p].name}: Versenkt! (${FLEET[ship]}er)`;
            if (FLEET.every((_, s) => sunk(t, s))) g.over = `🏆 ${players[p].name} hat die ganze Flotte versenkt!`;
          } else g.msg = `${players[p].name}: Treffer! Nochmal`;
        },
        leave(pid) { if (!g.over) g.over = `${players.find((p) => p.id !== pid).name} gewinnt (Gegner weg).`; },
        view(pid) {
          const p = players.findIndex((x) => x.id === pid);
          const mine = b[p], theirs = b[1 - p];
          const sunkCells = (board) => board.occ.map((s, i) => (s >= 0 && sunk(board, s) ? 1 : 0));
          const ts = sunkCells(theirs);
          return {
            phase: g.phase, over: g.over, msg: g.msg, turn: players[g.turn].id, ready: mine.ready,
            mine: mine.occ.map((s, i) => (s >= 0 ? (mine.shots[i] ? 'hit' : 'ship') : mine.shots[i] ? 'miss' : '')),
            enemy: theirs.shots.map((s, i) => (!s ? '' : ts[i] ? 'sunk' : theirs.occ[i] >= 0 ? 'hit' : 'miss')),
            enemyName: players[1 - p].name
          };
        }
      };
    },
    sound(p, v, ctx, play) {
      const diff = (a, b) => a.filter((x, i) => x !== b[i]);
      const changed = [...diff(v.enemy, p.enemy), ...diff(v.mine, p.mine)];
      if (changed.includes('sunk') || (v.msg !== p.msg && /Versenkt/.test(v.msg))) play('sunk');
      else if (changed.includes('hit')) play('boom');
      else if (changed.includes('miss')) play('splash');
    },
    render(root, v, ctx) {
      root.replaceChildren();
      const grid = (cells, onClick, cls) => {
        const g = el('div', `bs ${cls}`);
        cells.forEach((c, i) => {
          const d = el('div', `bc ${c}`);
          if (c === 'hit' || c === 'sunk') d.textContent = '✕';
          if (c === 'miss') d.textContent = '•';
          if (onClick) d.onclick = () => onClick(i);
          g.append(d);
        });
        return g;
      };
      const wrap = el('div', 'bswrap');
      const a = el('div', 'bsbox');
      a.append(el('h3', '', 'Deine Flotte'), grid(v.mine, null, 'own'));
      wrap.append(a);
      if (v.phase === 'fire') {
        const b = el('div', 'bsbox');
        b.append(el('h3', '', `Meer von ${v.enemyName}`), grid(v.enemy, (i) => ctx.act({ cell: i }), v.turn === ctx.me && !v.over ? 'enemy active' : 'enemy'));
        wrap.append(b);
      }
      root.append(wrap);
      const bar = el('div', 'actions');
      if (v.phase === 'place') {
        if (v.ready) bar.append(el('span', 'muted', 'Warte auf den Gegner …'));
        else {
          const s = el('button', 'btn ghost', '🔀 Neu verteilen'); s.onclick = () => ctx.act({ type: 'shuffle' });
          const r = el('button', 'btn', 'Flotte bereit'); r.onclick = () => ctx.act({ type: 'ready' });
          bar.append(s, r);
        }
      } else bar.append(el('span', '', v.over ? '' : v.turn === ctx.me ? 'Du bist dran – schieß aufs gegnerische Meer' : `${ctx.name(v.turn)} zielt …`), el('span', 'muted', v.msg));
      root.append(bar);
    }
  };

  // ================================================================ Memory
  const SYMBOLS = ['🐶', '🐱', '🦊', '🐼', '🐸', '🦁', '🐵', '🐧', '🦄', '🐙', '🦋', '🐢', '🍓', '🍕', '🚀', '⚽', '🎸', '🌈'];
  G.memory = {
    name: 'Memory', icon: '◧', group: 'duell', min: 2, max: 4, desc: 'Paare finden – wer hat mehr?',
    create(players, io) {
      const cards = shuffle([...SYMBOLS, ...SYMBOLS].map((s) => ({ s, owner: null })));
      const g = { open: [], turn: 0, score: players.map(() => 0), over: null, lock: false };
      return {
        act(pid, a) {
          if (g.over || g.lock) throw new Error('Moment …');
          const p = players.findIndex((x) => x.id === pid);
          if (p !== g.turn) throw new Error('Du bist nicht dran.');
          const i = Math.floor(a.card);
          const c = cards[i];
          if (!c || c.owner !== null || g.open.includes(i)) throw new Error('Diese Karte geht nicht.');
          g.open.push(i);
          if (g.open.length < 2) return;
          const [x, y] = g.open;
          if (cards[x].s === cards[y].s) {
            cards[x].owner = cards[y].owner = p;
            g.score[p]++;
            g.open = [];
            if (cards.every((k) => k.owner !== null)) {
              const max = Math.max(...g.score);
              const w = players.filter((_, k) => g.score[k] === max);
              g.over = w.length > 1 ? `Unentschieden zwischen ${w.map((q) => q.name).join(' und ')}!` : `🏆 ${w[0].name} gewinnt mit ${max} Paaren!`;
            }
          } else {
            g.lock = true;
            io.after(1300, () => { g.open = []; g.lock = false; g.turn = (g.turn + 1) % players.length; });
          }
        },
        leave(pid) {
          const i = players.findIndex((p) => p.id === pid);
          if (i < 0) return;
          players.splice(i, 1); g.score.splice(i, 1);
          if (players.length < 2) g.over = 'Alle anderen sind weg.';
          else g.turn %= players.length;
        },
        view: () => ({
          cards: cards.map((c, i) => (c.owner !== null || g.open.includes(i) ? { s: c.s, owner: c.owner } : null)),
          turn: players[g.turn].id, over: g.over, score: players.map((p, k) => ({ name: p.name, n: g.score[k], id: p.id }))
        })
      };
    },
    sound(p, v, ctx, play) {
      const open = (x) => x.cards.filter(Boolean).length;
      const own = (x) => x.cards.filter((c) => c && c.owner !== null).length;
      if (own(v) > own(p)) play('match');
      else if (open(v) > open(p)) play('flip');
    },
    render(root, v, ctx) {
      root.replaceChildren();
      const sc = el('div', 'scorebar');
      for (const s of v.score) sc.append(el('span', `sc${s.id === v.turn ? ' turn' : ''}`, `${s.name}: ${s.n}`));
      const grid = el('div', 'memgrid');
      v.cards.forEach((c, i) => {
        const d = el('div', `mem${c ? ' open' : ''}${c && c.owner !== null ? ' done p' + c.owner : ''}`, c ? c.s : '');
        d.onclick = () => !c && ctx.act({ card: i });
        grid.append(d);
      });
      const bar = el('div', 'actions');
      bar.append(el('span', '', v.over ? '' : v.turn === ctx.me ? 'Du bist dran – deck zwei Karten auf' : `${ctx.name(v.turn)} ist dran …`));
      root.append(sc, grid, bar);
    }
  };

  // ================================================================ Reaktions-Duell
  G.reaction = {
    name: 'Reaktions-Duell', icon: '⚡\uFE0E', group: 'duell', min: 2, max: 8, desc: 'Wer klickt am schnellsten?',
    rules: '10 Runden: Sobald das Feld grün wird, so schnell wie möglich klicken. Wer zu früh klickt, bekommt diese Runde keinen Punkt.',
    create(players, io) {
      const g = { round: 0, phase: 'wait', times: {}, score: Object.fromEntries(players.map((p) => [p.id, 0])), msg: '', over: null, best: {} };
      function next() {
        if (g.round >= 10) {
          const max = Math.max(...Object.values(g.score));
          const w = players.filter((p) => g.score[p.id] === max);
          g.over = w.length > 1 ? `Unentschieden: ${w.map((p) => p.name).join(', ')}` : `🏆 ${w[0].name} ist am schnellsten!`;
          return;
        }
        g.round++;
        g.phase = 'ready';
        g.times = {};
        io.after(1800 + Math.random() * 3200, () => { g.phase = 'go'; io.event({ go: g.round }); io.after(3000, finish); });
      }
      function finish() {
        if (g.phase !== 'go') return;
        g.phase = 'result';
        const ok = Object.entries(g.times).filter(([, t]) => t > 0).sort((a, b) => a[1] - b[1]);
        if (ok.length) { g.score[ok[0][0]]++; g.msg = `${players.find((p) => p.id === ok[0][0]).name} war am schnellsten (${ok[0][1]} ms)`; }
        else g.msg = 'Niemand hat rechtzeitig geklickt.';
        for (const [id, t] of ok) if (!g.best[id] || t < g.best[id]) g.best[id] = t;
        io.after(2500, next);
      }
      io.after(1500, next);
      return {
        act(pid, a) {
          if (g.times[pid] !== undefined) return;
          if (g.phase === 'ready') { g.times[pid] = -1; return; }
          if (g.phase !== 'go' || a.round !== g.round) return;
          g.times[pid] = Math.max(1, Math.min(3000, Math.round(Number(a.ms) || 3000)));
          if (players.every((p) => g.times[p.id] !== undefined)) finish();
        },
        leave(pid) { const i = players.findIndex((p) => p.id === pid); if (i >= 0) players.splice(i, 1); if (players.length < 2) g.over = 'Alle anderen sind weg.'; },
        view: () => ({
          round: g.round, phase: g.phase, msg: g.msg, over: g.over,
          rows: players.map((p) => ({ id: p.id, name: p.name, score: g.score[p.id], t: g.times[p.id], best: g.best[p.id] }))
        })
      };
    },
    render(root, v, ctx) {
      const st = G.reaction._st || (G.reaction._st = { goRound: 0, goAt: 0, early: 0, clicked: 0 });
      if (v.phase === 'wait') Object.assign(st, { goRound: 0, early: 0, clicked: 0 });
      st.round = v.round;
      st.phase = v.phase;
      let pad = root.querySelector('.rpad');
      if (!pad) {
        root.replaceChildren();
        pad = el('div', 'rpad');
        pad.addEventListener('mousedown', () => {
          const r = st.round;
          if (st.goRound === r && st.clicked !== r && st.early !== r) {
            st.clicked = r;
            ctx.act({ round: r, ms: performance.now() - st.goAt });
            pad.className = 'rpad';
            pad.textContent = 'Geklickt!';
          } else if (st.phase === 'ready' && st.goRound !== r && st.early !== r) {
            st.early = r;
            window.SFX.play('buzz');
            ctx.act({ round: r, early: true });
            pad.className = 'rpad early';
            pad.textContent = 'Zu früh! 😬';
          }
        });
        root.append(pad, el('div', 'rtable'));
      }
      const me = v.rows.find((r) => r.id === ctx.me) || {};
      if (v.over) { pad.className = 'rpad'; pad.textContent = v.over; }
      else if (v.phase === 'wait') { pad.className = 'rpad'; pad.textContent = 'Gleich geht\u2019s los …'; }
      else if (v.phase === 'result') { pad.className = 'rpad'; pad.textContent = v.msg; }
      else if (st.early === v.round) { pad.className = 'rpad early'; pad.textContent = 'Zu früh! 😬'; }
      else if (st.clicked === v.round) { pad.className = 'rpad'; pad.textContent = me.t > 0 ? `${me.t} ms` : 'Geklickt!'; }
      else if (st.goRound === v.round) { pad.className = 'rpad go'; pad.textContent = 'JETZT KLICKEN!'; }
      else { pad.className = 'rpad wait'; pad.textContent = `Runde ${v.round}/10 – warten, bis es grün wird …`; }
      const tbl = root.querySelector('.rtable');
      tbl.replaceChildren(...v.rows.map((r) => {
        const d = el('div', `rrow${r.id === ctx.me ? ' me' : ''}`);
        d.append(el('b', '', r.name), el('span', '', `${r.score} Punkte`), el('span', 'muted small', r.best ? `Bestzeit ${r.best} ms` : ''));
        return d;
      }));
    },
    event(root, e) {
      const st = G.reaction._st || (G.reaction._st = { goRound: 0, goAt: 0, early: 0, clicked: 0 });
      if (!e.go) return;
      st.goRound = e.go;
      st.goAt = performance.now();
      if (st.early !== e.go) window.SFX.play('go');
      const pad = root.querySelector('.rpad');
      if (pad && st.early !== e.go) { pad.className = 'rpad go'; pad.textContent = 'JETZT KLICKEN!'; }
    }
  };
})();
