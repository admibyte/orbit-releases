// Solo-Spiele mit Bestenliste: Snake, 2048, Blöcke
(() => {
  const G = (window.GAMES = window.GAMES || {});
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  function keys(handler) {
    const fn = (e) => {
      const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right', ' ': 'space', p: 'pause', P: 'pause' }[e.key];
      if (k) { e.preventDefault(); handler(k); }
    };
    document.addEventListener('keydown', fn);
    return () => document.removeEventListener('keydown', fn);
  }
  function scoreLine(stage) {
    const s = window.el('div', 'solo-score', 'Punkte: 0');
    stage.append(s);
    return (v) => (s.textContent = `Punkte: ${v}`);
  }

  // ================================================================ Snake
  G.snake = {
    name: 'Snake', icon: '∿', group: 'solo', solo: true, desc: 'Fressen, wachsen, nicht beißen',
    help: 'Steuern mit Pfeiltasten oder WASD. Jeder Happen macht dich schneller.',
    start(stage, ctx) {
      const N = 24, S = 24;
      const c = document.createElement('canvas');
      c.width = c.height = N * S;
      stage.append(c);
      const set = scoreLine(stage);
      const g = c.getContext('2d');
      let snake = [[12, 12], [11, 12], [10, 12]], dir = [1, 0], queue = [], food = null, score = 0, speed = 130, dead = false, t;
      const place = () => { do { food = [Math.floor(Math.random() * N), Math.floor(Math.random() * N)]; } while (snake.some(([x, y]) => x === food[0] && y === food[1])); };
      place();
      const accent = css('--accent', '#7c6cff'), accent2 = css('--accent-2', '#39d0ff');
      const draw = () => {
        g.fillStyle = css('--panel-0', '#0f1224');
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#fb7185';
        g.beginPath(); g.arc(food[0] * S + S / 2, food[1] * S + S / 2, S / 2.6, 0, 7); g.fill();
        snake.forEach(([x, y], i) => { g.fillStyle = i ? accent : accent2; g.fillRect(x * S + 2, y * S + 2, S - 4, S - 4); });
      };
      const step = () => {
        if (queue.length) dir = queue.shift();
        const head = [(snake[0][0] + dir[0] + N) % N, (snake[0][1] + dir[1] + N) % N];
        if (snake.some(([x, y]) => x === head[0] && y === head[1])) { dead = true; draw(); stopKeys(); window.SFX.play('over'); return ctx.done(score); }
        snake.unshift(head);
        if (head[0] === food[0] && head[1] === food[1]) { window.SFX.play('eat'); score += 10; set(score); place(); speed = Math.max(60, speed - 3); } else snake.pop();
        draw();
        t = setTimeout(step, speed);
      };
      const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const stopKeys = keys((k) => {
        const d = D[k];
        if (!d) return;
        const last = queue.length ? queue[queue.length - 1] : dir;
        if (d[0] !== -last[0] || d[1] !== -last[1]) queue.push(d);
      });
      draw();
      t = setTimeout(step, 600);
      return () => { clearTimeout(t); stopKeys(); dead = true; };
    }
  };

  // ================================================================ 2048
  G.g2048 = {
    name: '2048', icon: '⊞', group: 'solo', solo: true, desc: 'Zahlen schieben und verbinden',
    help: 'Pfeiltasten oder WASD schieben alle Kacheln. Gleiche Zahlen verschmelzen. Schaffst du 2048?',
    start(stage, ctx) {
      const el = window.el;
      const board = el('div', 'b2048');
      stage.append(board);
      const set = scoreLine(stage);
      let grid = Array(16).fill(0), score = 0, over = false, lastScore = 0;
      const add = () => { const free = grid.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0); if (free.length) grid[free[Math.floor(Math.random() * free.length)]] = Math.random() < 0.9 ? 2 : 4; };
      const draw = () => board.replaceChildren(...grid.map((v) => el('div', `t2048 v${Math.min(v, 4096)}`, v ? String(v) : '')));
      const line = (idx) => idx.map((i) => grid[i]);
      const slide = (vals) => {
        const a = vals.filter(Boolean);
        for (let i = 0; i < a.length - 1; i++) if (a[i] === a[i + 1]) { a[i] *= 2; score += a[i]; a.splice(i + 1, 1); }
        while (a.length < 4) a.push(0);
        return a;
      };
      const lines = { left: [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => r * 4 + c)) };
      lines.right = lines.left.map((l) => l.slice().reverse());
      lines.up = [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((r) => r * 4 + c));
      lines.down = lines.up.map((l) => l.slice().reverse());
      const canMove = () => grid.includes(0) || grid.some((v, i) => (i % 4 < 3 && grid[i + 1] === v) || (i < 12 && grid[i + 4] === v));
      const stopKeys = keys((k) => {
        if (over || !lines[k]) return;
        const before = grid.join();
        for (const l of lines[k]) { const n = slide(line(l)); l.forEach((i, j) => (grid[i] = n[j])); }
        if (grid.join() !== before) { window.SFX.play(score > lastScore ? 'merge' : 'move'); lastScore = score; add(); set(score); draw(); }
        if (!canMove()) { over = true; stopKeys(); window.SFX.play('over'); ctx.done(score); }
      });
      add(); add(); draw();
      return () => stopKeys();
    }
  };

  // ================================================================ Blöcke (Tetris-artig)
  const SHAPES = [
    [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[0, 0], [0, 1], [1, 1], [2, 1]], [[2, 0], [0, 1], [1, 1], [2, 1]], [[1, 0], [2, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]]
  ];
  // Designs für Blöcke: Steine (style + Farben), Spielfeld (bg/grid) und Rahmen (frame, sonst Level-Farbe)
  const LOOKS = {
    modern: { name: 'Modern', style: 'bevel', bg: ['#11142b', '#0a0c1c'], grid: 'dots', cols: ['#22d3ee', '#facc15', '#a855f7', '#3b82f6', '#f97316', '#22c55e', '#ef4444'] },
    neon: { name: 'Neon', style: 'neon', bg: ['#05050c'], grid: 'lines', gridCol: '#11112a', cols: ['#00f0ff', '#fff200', '#ff00e6', '#3d7bff', '#ff8a00', '#39ff14', '#ff2a4d'] },
    retro: { name: 'Retro', style: 'retro', bg: ['#9bbc0f'], grid: 'lines', gridCol: '#8bac0f', cols: ['#0f380f', '#306230', '#0f380f', '#306230', '#0f380f', '#306230', '#0f380f'], pat: [0, 1, 2, 0, 1, 2, 1] },
    klassik: { name: 'Klassik', style: 'nes', bg: ['#000000'], grid: null, cols: ['#3cbcfc', '#f8b800', '#d800cc', '#0058f8', '#f87858', '#00a800', '#d82800'] },
    pastell: { name: 'Pastell', style: 'pastel', bg: ['#fdf4ff', '#eef2ff'], grid: 'dots', gridCol: 'rgba(120,90,200,.18)', cols: ['#7dd3fc', '#fde68a', '#d8b4fe', '#a5b4fc', '#fdba74', '#86efac', '#fda4af'] },
    weltraum: { name: 'Weltraum', style: 'bevel', bg: ['#0b0420', '#020617'], stars: true, grid: null, cols: ['#38bdf8', '#fbbf24', '#c084fc', '#6366f1', '#fb923c', '#34d399', '#f472b6'] },
    kristall: { name: 'Kristall', style: 'crystal', bg: ['#06232b', '#020b10'], grid: 'lines', gridCol: 'rgba(103,232,249,.07)', cols: ['#67e8f9', '#fde047', '#e879f9', '#818cf8', '#fdba74', '#6ee7b7', '#fb7185'] },
    suess: { name: 'Süßigkeiten', style: 'candy', bg: ['#3b0a2a', '#1e0524'], grid: 'dots', gridCol: 'rgba(255,255,255,.06)', cols: ['#22d3ee', '#fde047', '#e879f9', '#60a5fa', '#fb923c', '#4ade80', '#f43f5e'] }
  };
  const pref = (k, d) => { try { return localStorage.getItem('orbit-blocks-' + k) || d; } catch { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem('orbit-blocks-' + k, v); } catch {} };

  G.blocks = {
    name: 'Blöcke', icon: '▦', group: 'solo', solo: true, desc: 'Reihen füllen und abräumen',
    help: '← → bewegen (gedrückt halten = schnell gleiten), ↑ oder X drehen, Y/Z oder Strg andersherum, ↓ schneller, Leertaste fallen lassen, C oder Umschalt: Stein zur Seite legen (Halten), P Pause. Alle 10 Reihen steigt das Level – je höher, desto schneller und desto mehr Punkte.',
    start(stage, ctx) {
      const el = window.el;
      const W = 10, H = 20, S = 30;
      let lookId = LOOKS[pref('look', 'modern')] ? pref('look', 'modern') : 'modern';
      let look = LOOKS[lookId];
      let musicId = pref('music', 'a');
      let best = Number(pref('best', '0')) || 0;
      const opt = { ghost: pref('ghost', '1') === '1', pops: pref('pops', '1') === '1', grid: pref('grid', '1') === '1', shake: pref('shake', '1') === '1', sparks: pref('sparks', '1') === '1', glide: pref('glide', '1') === '1', cap: pref('cap', '0') };

      // ---------------------------------------------------------------- Aufbau
      const opts = el('div', 'blk-opts');
      const gear = el('button', 'btn ghost small', '⚙️ Design & Einstellungen');
      gear.onclick = () => openSettings();
      const lookName = el('span', 'small muted', `Design: ${look.name}`);
      opts.append(gear, lookName);
      const mini = (w = 4, h = 3) => { const cv = document.createElement('canvas'); cv.width = w * 24; cv.height = h * 24; return cv; };
      const card = (title, ...kids) => { const c2 = el('div', 'blk-card'); c2.append(el('div', 'blk-cap', title), ...kids); return c2; };

      const holdC = mini();
      const scoreV = el('div', 'blk-big', '0');
      const bestV = el('div', 'blk-mid', best.toLocaleString('de-DE'));
      const linesV = el('div', 'blk-mid', '0');
      const left = el('div', 'blk-col');
      left.append(card('Halten', holdC), card('Punkte', scoreV), card('Rekord', bestV), card('Reihen', linesV));

      const c = document.createElement('canvas');
      c.width = W * S; c.height = H * S;
      c.className = 'blk-field';
      const fx = el('div', 'blk-fx');      // Einblendungen (TETRIS!, Level up, …)
      const well = el('div', 'blk-well');
      well.append(c, fx);

      const levelV = el('div', 'blk-level', '1');
      const lvBar = el('i');
      const lvBarBox = el('div', 'blk-bar'); lvBarBox.append(lvBar);
      const lvHint = el('div', 'blk-hint', '');
      const nextCs = [mini(4, 3), mini(4, 2.4), mini(4, 2.4)];
      nextCs.forEach((cv, i) => { cv.className = i ? 'small' : ''; });
      const nextBox = el('div', 'blk-next'); nextBox.append(...nextCs);
      const right = el('div', 'blk-col');
      const buddyC = document.createElement('canvas');
      buddyC.className = 'blk-buddy';
      right.append(card('Level', levelV, lvBarBox, lvHint), card('Als Nächstes', nextBox), buddyC);

      const root = el('div', 'blk');
      root.dataset.look = lookId;
      root.append(left, well, right);
      const panel = el('div', 'blk-set hidden');
      stage.append(opts, root, panel);
      const g = c.getContext('2d');

      // Spielgefährte (kleine Figur, die mit Steinen spielt)
      let buddyId = pref('buddy', 'katze');
      let buddy = null;
      const startBuddy = () => {
        if (buddy) { buddy.destroy(); buddy = null; }
        buddyC.classList.toggle('hidden', buddyId === 'aus' || !window.BlockBuddy);
        if (buddyId === 'aus' || !window.BlockBuddy) return;
        buddy = window.BlockBuddy.create(buddyC, { kind: buddyId, block: (g2, k, x, y, size) => g2.drawImage(spriteOf(k), x, y, size, size) });
        if (paused) buddy.pause(true);
        if (over) buddy.over();
      };
      const bud = (fn, ...a) => { if (buddy) buddy[fn](...a); };

      // ---------------------------------------------------------------- Zustand
      const field = Array.from({ length: H }, () => Array(W).fill(-1));
      let piece = null, score = 0, shownScore = 0, lines = 0, level = 0, t, over = false, paused = false;
      let hold = -1, holdUsed = false;
      let clearing = null;            // { rows: [y…], until }
      const particles = [];
      let trail = null;               // Spur beim Fallenlassen { x0, x1, y0, y1, k, until }
      const bag = [];
      const draw7 = () => { if (!bag.length) bag.push(...[0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5)); return bag.pop(); };
      const queue = [draw7(), draw7(), draw7()];

      const playMusic = () => {
        if (musicId === 'off' || over) return window.SFX.stopMusic();
        window.SFX.startMusic(window.TRACKS[musicId]);
        tempo();
      };
      const tempo = () => {
        const top = field.findIndex((r) => r.some((v) => v >= 0));
        const danger = top >= 0 && top < 6;
        window.SFX.musicSpeed((1 + Math.min(level, 10) * 0.03) * (danger ? 1.2 : 1));
        well.classList.toggle('danger', danger);
        bud('danger', danger);
      };
      const set = (v) => ctx.score && ctx.score(v);
      const setLook = (id) => {
        lookId = id; look = LOOKS[id]; setPref('look', id);
        sprites.clear(); starBg = null;
        root.dataset.look = id;
        lookName.textContent = `Design: ${look.name}`;
        drawSide(); draw();
      };
      const showStats = () => {
        linesV.textContent = String(lines);
        levelV.textContent = String(level + 1);
        const inLevel = lines % 10;
        lvBar.style.width = `${inLevel * 10}%`;
        lvHint.textContent = `noch ${10 - inLevel} ${10 - inLevel === 1 ? 'Reihe' : 'Reihen'} bis Level ${level + 2}`;
        root.style.setProperty('--hue', String((250 + level * 33) % 360));
        if (score > best) { if (best > 0 && !bestV.classList.contains('new')) bud('best'); best = score; bestV.textContent = best.toLocaleString('de-DE'); bestV.classList.add('new'); setPref('best', String(best)); }
        set(score);
      };

      // Einblendung im Spielfeld (z.B. "TETRIS!", "+800", "LEVEL 5")
      const pop = (text, cls = '', sub = '') => {
        if (!opt.pops && cls !== 'over') return;
        const n = el('div', `blk-pop ${cls}`);
        n.append(el('b', '', text));
        if (sub) n.append(el('span', '', sub));
        fx.append(n);
        setTimeout(() => n.remove(), 1500);
      };
      const shake = () => { if (!opt.shake) return; well.classList.remove('shake'); void well.offsetWidth; well.classList.add('shake'); };

      const spawn = () => {
        const k = queue.shift();
        queue.push(draw7());
        piece = { k, cells: SHAPES[k].map(([x, y]) => [x, y]), x: 3, y: 0 };
        holdUsed = false;
        bud('look', 0.4);
        drawSide();
        if (hit(piece.cells, piece.x, piece.y)) gameOver();
      };
      const gameOver = () => {
        over = true;
        draw();
        stopKeys();
        window.SFX.stopMusic();
        window.SFX.play('over');
        well.classList.add('over');
        bud('over');
        pop('GAME OVER', 'over', `Level ${level + 1} · ${lines} Reihen${score >= best && score > 0 ? ' · neuer Rekord!' : ''}`);
        ctx.done(score);
      };
      const hit = (cells, px, py) => cells.some(([x, y]) => { const fx2 = px + x, fy = py + y; return fx2 < 0 || fx2 >= W || fy >= H || (fy >= 0 && field[fy][fx2] >= 0); });

      const lock = () => {
        for (const [x, y] of piece.cells) if (piece.y + y >= 0) field[piece.y + y][piece.x + x] = piece.k;
        const full = [];
        for (let y = 0; y < H; y++) if (field[y].every((v) => v >= 0)) full.push(y);
        piece = null;
        if (!full.length) { window.SFX.play('land'); tempo(); spawn(); return; }
        // Reihen kurz aufleuchten lassen, Funken sprühen – danach abräumen
        clearing = { rows: full, until: performance.now() + 280 };
        if (opt.sparks) for (const y of full) for (let x = 0; x < W; x++) {
          const col = look.cols[field[y][x]] || '#fff';
          for (let i = 0; i < 3; i++) particles.push({ x: (x + 0.5) * S, y: (y + 0.5) * S, vx: (Math.random() - 0.5) * 7, vy: (Math.random() - 0.9) * 6, life: 1, col });
        }
        if (full.length === 4) { window.SFX.play('tetris'); shake(); } else window.SFX.play('line');
      };
      const finishClear = () => {
        const n = clearing.rows.length;
        for (const y of clearing.rows) { field.splice(y, 1); field.unshift(Array(W).fill(-1)); }
        clearing = null;
        const pts = [0, 100, 300, 500, 800][n] * (level + 1);
        score += pts;
        lines += n;
        pop(['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!'][n], n === 4 ? 'tetris' : '', `+${pts}`);
        bud('line', n);
        const lv = Math.floor(lines / 10);
        if (lv > level) {
          level = lv;
          window.SFX.play('correct');
          setTimeout(() => pop(`LEVEL ${level + 1}`, 'levelup', 'schneller & mehr Punkte'), 350);
          bud('level');
          root.classList.remove('lvup'); void root.offsetWidth; root.classList.add('lvup');
        }
        showStats();
        tempo();
        spawn();
      };

      // ---------------------------------------------------------------- Zeichnen
      // Kästchen einmal vorzeichnen und danach nur noch kopieren (schnell auch bei hohem Tempo)
      const sprites = new Map();
      const spriteOf = (k) => {
        const key = `${look.style}|${k}|0|24`;
        if (!sprites.has(key)) { const spr = document.createElement('canvas'); spr.width = spr.height = 24; paint(spr.getContext('2d'), k, 24, false); sprites.set(key, spr); }
        return sprites.get(key);
      };
      function cell(g2, x, y, k, size, ghost) {
        const key = `${look.style}|${k}|${ghost ? 1 : 0}|${size}`;
        let spr = sprites.get(key);
        if (!spr) {
          spr = document.createElement('canvas');
          spr.width = size; spr.height = size;
          paint(spr.getContext('2d'), k, size, ghost);
          sprites.set(key, spr);
        }
        g2.drawImage(spr, x * size, Math.round(y * size));
      }
      const shade = (hex, f) => {
        const n = parseInt(hex.slice(1), 16);
        const ch = (v) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))));
        return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
      };
      const rr = (g2, x, y, w, h, r) => { g2.beginPath(); g2.moveTo(x + r, y); g2.arcTo(x + w, y, x + w, y + h, r); g2.arcTo(x + w, y + h, x, y + h, r); g2.arcTo(x, y + h, x, y, r); g2.arcTo(x, y, x + w, y, r); g2.closePath(); };
      function paint(g2, k, size, ghost) {
        const col = look.cols[k];
        if (look.style === 'retro') {
          const p = look.pat[k];
          if (!ghost) { g2.fillStyle = col; g2.fillRect(1, 1, size - 2, size - 2); }
          g2.strokeStyle = '#0f380f';
          g2.lineWidth = 2;
          g2.strokeRect(2, 2, size - 4, size - 4);
          if (!ghost) {
            g2.fillStyle = '#8bac0f';
            if (p === 1) g2.fillRect(size / 2 - 3, size / 2 - 3, 6, 6);
            if (p === 2) { g2.fillRect(6, 6, size - 12, 3); g2.fillRect(6, size - 9, size - 12, 3); }
          }
          return;
        }
        if (look.style === 'neon') {
          g2.save();
          g2.shadowColor = col;
          g2.shadowBlur = ghost ? 4 : 12;
          g2.strokeStyle = col;
          g2.lineWidth = 2;
          rr(g2, 4, 4, size - 8, size - 8, 4);
          g2.stroke();
          if (!ghost) { g2.fillStyle = col + '40'; g2.fill(); g2.fillStyle = col + '90'; g2.fillRect(8, 8, size - 16, 3); }
          g2.restore();
          return;
        }
        if (look.style === 'nes') {
          // klassisch: Kästchen mit schwarzem Rand und kleinem Lichtpunkt
          if (ghost) { g2.strokeStyle = col; g2.lineWidth = 2; g2.strokeRect(2, 2, size - 4, size - 4); return; }
          g2.fillStyle = '#000'; g2.fillRect(0, 0, size, size);
          g2.fillStyle = col; g2.fillRect(1, 1, size - 2, size - 2);
          g2.fillStyle = shade(col, 0.55); g2.fillRect(4, 4, size - 8, size - 8);
          g2.fillStyle = col; g2.fillRect(7, 7, size - 11, size - 11);
          g2.fillStyle = '#fff'; g2.fillRect(3, 3, 4, 4);
          return;
        }
        if (look.style === 'pastel') {
          if (ghost) { g2.strokeStyle = shade(col, -0.25); g2.lineWidth = 2; g2.setLineDash([4, 3]); rr(g2, 3, 3, size - 6, size - 6, 7); g2.stroke(); return; }
          rr(g2, 2, 3, size - 4, size - 4, 8); g2.fillStyle = shade(col, -0.22); g2.fill();       // weicher Schatten unten
          rr(g2, 2, 1.5, size - 4, size - 5, 8); g2.fillStyle = col; g2.fill();
          const gr = g2.createLinearGradient(0, 2, 0, size / 2);
          gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
          rr(g2, 5, 4, size - 10, size / 2 - 3, 5); g2.fillStyle = gr; g2.fill();
          return;
        }
        if (look.style === 'crystal') {
          rr(g2, 2, 2, size - 4, size - 4, 4);
          g2.fillStyle = col + (ghost ? '14' : '55'); g2.fill();
          g2.strokeStyle = col; g2.lineWidth = ghost ? 1 : 2; g2.stroke();
          if (ghost) return;
          const gr = g2.createLinearGradient(0, 0, size, size);
          gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.35, 'rgba(255,255,255,.12)'); gr.addColorStop(0.55, 'rgba(255,255,255,0)'); gr.addColorStop(0.8, 'rgba(255,255,255,.18)');
          rr(g2, 4, 4, size - 8, size - 8, 3); g2.fillStyle = gr; g2.fill();
          g2.strokeStyle = 'rgba(255,255,255,.6)'; g2.lineWidth = 1;
          g2.beginPath(); g2.moveTo(6, size - 8); g2.lineTo(size - 8, 6); g2.stroke();
          return;
        }
        if (look.style === 'candy') {
          if (ghost) { g2.strokeStyle = col; g2.lineWidth = 2; rr(g2, 3, 3, size - 6, size - 6, 10); g2.stroke(); return; }
          const gr = g2.createRadialGradient(size * 0.38, size * 0.35, 2, size / 2, size / 2, size * 0.7);
          gr.addColorStop(0, shade(col, 0.45)); gr.addColorStop(0.6, col); gr.addColorStop(1, shade(col, -0.35));
          rr(g2, 1.5, 1.5, size - 3, size - 3, 10); g2.fillStyle = gr; g2.fill();
          g2.fillStyle = 'rgba(255,255,255,.8)';
          g2.beginPath(); g2.ellipse(size * 0.36, size * 0.28, size * 0.17, size * 0.08, -0.5, 0, Math.PI * 2); g2.fill();
          g2.fillStyle = 'rgba(255,255,255,.5)';
          g2.beginPath(); g2.arc(size * 0.66, size * 0.22, 1.8, 0, Math.PI * 2); g2.fill();
          return;
        }
        // Modern: glänzender Edelstein-Look mit abgerundeten Ecken
        const m = 1.5, r = 5;
        if (ghost) {
          g2.strokeStyle = col; g2.lineWidth = 2;
          rr(g2, m + 1, m + 1, size - 2 * m - 2, size - 2 * m - 2, r);
          g2.stroke();
          g2.fillStyle = col + '22'; g2.fill();
          return;
        }
        const gr = g2.createLinearGradient(0, 0, size, size);
        gr.addColorStop(0, shade(col, 0.35));
        gr.addColorStop(0.5, col);
        gr.addColorStop(1, shade(col, -0.35));
        rr(g2, m, m, size - 2 * m, size - 2 * m, r);
        g2.fillStyle = gr;
        g2.fill();
        // innere Fläche, leicht abgesetzt
        const inner = g2.createLinearGradient(0, 6, 0, size - 6);
        inner.addColorStop(0, shade(col, 0.15));
        inner.addColorStop(1, shade(col, -0.12));
        rr(g2, 6, 6, size - 12, size - 12, 3);
        g2.fillStyle = inner;
        g2.fill();
        // Glanz oben links
        g2.fillStyle = 'rgba(255,255,255,.45)';
        rr(g2, 5, 4, size * 0.45, 3, 1.5);
        g2.fill();
        g2.fillStyle = 'rgba(255,255,255,.25)';
        g2.fillRect(4, 6, 2.5, size * 0.4);
        // dunkle Kante
        g2.strokeStyle = shade(col, -0.5);
        g2.lineWidth = 1;
        rr(g2, m + 0.5, m + 0.5, size - 2 * m - 1, size - 2 * m - 1, r);
        g2.stroke();
      }
      let starBg = null;
      function bg(g2, w, h, small) {
        if (look.bg.length > 1) {
          const gr = g2.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, look.bg[0]); gr.addColorStop(1, look.bg[1]);
          g2.fillStyle = gr;
        } else g2.fillStyle = look.bg[0];
        g2.fillRect(0, 0, w, h);
        if (look.stars) {
          // Sternenhimmel einmal vorzeichnen
          if (!starBg) {
            starBg = document.createElement('canvas');
            starBg.width = W * S; starBg.height = H * S;
            const sg = starBg.getContext('2d');
            for (let i = 0; i < 140; i++) {
              const x = Math.random() * starBg.width, y = Math.random() * starBg.height, r2 = Math.random() * 1.4 + 0.3;
              sg.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`;
              sg.beginPath(); sg.arc(x, y, r2, 0, Math.PI * 2); sg.fill();
            }
            const neb = sg.createRadialGradient(starBg.width * 0.7, starBg.height * 0.3, 10, starBg.width * 0.7, starBg.height * 0.3, 220);
            neb.addColorStop(0, 'rgba(168,85,247,.25)'); neb.addColorStop(1, 'rgba(168,85,247,0)');
            sg.fillStyle = neb; sg.fillRect(0, 0, starBg.width, starBg.height);
          }
          g2.drawImage(starBg, 0, 0, w, h);
        }
        if (small || !opt.grid) return;
        if (look.grid === 'dots') {
          g2.fillStyle = look.gridCol || 'rgba(255,255,255,.07)';
          for (let x = 1; x < W; x++) for (let y = 1; y < H; y++) g2.fillRect(x * S - 1, y * S - 1, 2, 2);
        } else if (look.grid === 'lines') {
          g2.strokeStyle = look.gridCol || 'rgba(255,255,255,.06)';
          g2.lineWidth = 1;
          for (let x = S; x < w; x += S) { g2.beginPath(); g2.moveTo(x + 0.5, 0); g2.lineTo(x + 0.5, h); g2.stroke(); }
          for (let y = S; y < h; y += S) { g2.beginPath(); g2.moveTo(0, y + 0.5); g2.lineTo(w, y + 0.5); g2.stroke(); }
        }
      }
      function draw() {
        const now = performance.now();
        bg(g, c.width, c.height);
        field.forEach((r, y) => r.forEach((k, x) => k >= 0 && cell(g, x, y, k, S)));
        if (clearing) {
          const f = Math.max(0, (clearing.until - now) / 280);
          g.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * Math.abs(Math.sin(f * Math.PI * 2))})`;
          for (const y of clearing.rows) g.fillRect(0, y * S, c.width, S);
        }
        if (trail && now < trail.until) {
          const a = (trail.until - now) / 160;
          const gr = g.createLinearGradient(0, trail.y0 * S, 0, trail.y1 * S);
          gr.addColorStop(0, 'rgba(255,255,255,0)');
          gr.addColorStop(1, `rgba(255,255,255,${0.35 * a})`);
          g.fillStyle = gr;
          g.fillRect(trail.x0 * S, trail.y0 * S, (trail.x1 - trail.x0) * S, (trail.y1 - trail.y0) * S);
        }
        if (piece && !over) {
          let gy = piece.y;
          while (!hit(piece.cells, piece.x, gy + 1)) gy++;
          g.globalAlpha = look.style === 'bevel' ? 0.55 : 0.5;
          if (opt.ghost && gy !== piece.y) for (const [x, y] of piece.cells) cell(g, piece.x + x, gy + y, piece.k, S, true);
          g.globalAlpha = 1;
          // bei hohem Tempo gleitet der Stein zwischen den Reihen statt zu springen (wirkt viel ruhiger)
          const off = opt.glide && !over && !paused && !clearing && gy !== piece.y ? Math.min(0.95, fallAcc) : 0;
          for (const [x, y] of piece.cells) cell(g, piece.x + x, piece.y + y + off, piece.k, S);
        }
        // Funken
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.life -= 0.025;
          if (p.life <= 0) { particles.splice(i, 1); continue; }
          g.globalAlpha = p.life;
          g.fillStyle = p.col;
          g.fillRect(p.x - 2, p.y - 2, 4, 4);
        }
        g.globalAlpha = 1;
        if (paused && !settingsOpen) {
          g.fillStyle = 'rgba(5,6,15,.7)';
          g.fillRect(0, 0, c.width, c.height);
          g.fillStyle = '#fff';
          g.font = 'bold 30px Segoe UI, sans-serif';
          g.textAlign = 'center';
          g.fillText('PAUSE', c.width / 2, c.height / 2);
          g.font = '14px Segoe UI, sans-serif';
          g.fillText('P drücken zum Weiterspielen', c.width / 2, c.height / 2 + 26);
        }
        // Punkte hochzählen lassen
        if (shownScore !== score) {
          shownScore += Math.max(1, Math.ceil((score - shownScore) / 6));
          if (shownScore > score) shownScore = score;
          scoreV.textContent = shownScore.toLocaleString('de-DE');
        }
      }
      function drawMini(cv, k, dim) {
        const g2 = cv.getContext('2d');
        g2.clearRect(0, 0, cv.width, cv.height);
        if (k < 0) return;
        const cells = SHAPES[k];
        const w = Math.max(...cells.map(([x]) => x)) + 1, h = Math.max(...cells.map(([, y]) => y)) + 1;
        const size = 22;
        g2.save();
        g2.globalAlpha = dim ? 0.35 : 1;
        g2.translate((cv.width - w * size) / 2, (cv.height - h * size) / 2);
        for (const [x, y] of cells) cell(g2, x, y, k, size);
        g2.restore();
      }
      function drawSide() {
        queue.forEach((k, i) => drawMini(nextCs[i], k));
        drawMini(holdC, hold, holdUsed);
      }

      // ---- Tempo: bis Level 11 wie bisher (100 ms pro Reihe), danach nur noch sanft schneller (bis 45 ms).
      //      Früher sprang es bei Level 12 schlagartig auf 70 ms und dann bis 30 ms – das war kaum noch spielbar.
      //      Optional lässt sich das Tempo bei Level 10 oder 15 deckeln (Punkte zählen weiter mit dem echten Level).
      const gravityMs = () => {
        const cap = Number(opt.cap) || 0;
        const l = cap ? Math.min(level, cap - 1) : level;
        // bis Level 6 wie gewohnt, danach wird es jedes Level nur noch ~10 % schneller (Level 11: 236 ms, Level 16: 139 ms, frühestens ab Level 21: 60 ms)
        return l <= 5 ? 650 - l * 50 : Math.max(60, 400 * Math.pow(0.9, l - 5));
      };
      // ---- Bildrate mitschreiben (für Feedback: wie flüssig lief es zuletzt?)
      const perf = { frames: 0, since: performance.now(), fps: 60, hitches: [], byLevel: {}, started: performance.now() };
      const notePerf = (now, dt) => {
        perf.frames++;
        const L = perf.byLevel[level + 1] || (perf.byLevel[level + 1] = { f: 0, ms: 0, r: 0, max: 0 });
        L.f++; L.ms += Math.min(dt, 1000); if (dt > 40) L.r++; if (dt > L.max) L.max = dt;
        if (dt > 40) perf.hitches.push(now);
        if (now - perf.since >= 2000) { perf.fps = Math.round(perf.frames * 1000 / (now - perf.since)); perf.frames = 0; perf.since = now; }
        while (perf.hitches.length && perf.hitches[0] < now - 60000) perf.hitches.shift();
      };
      // ---- Lock-Verzögerung: liegt ein Stein auf, bleiben 0,5 s zum Schieben/Drehen (wie im echten Tetris).
      //      Jede gelungene Bewegung setzt die Zeit zurück – höchstens 15-mal, damit man nicht ewig schieben kann.
      const LOCK_MS = 500, LOCK_RESETS = 15;
      let lockAt = 0, resets = 0, fallAcc = 0, last = 0, raf = 0;
      const grounded = () => hit(piece.cells, piece.x, piece.y + 1);
      const moved = () => {
        if (grounded()) { if (resets < LOCK_RESETS) { resets++; lockAt = performance.now() + LOCK_MS; } }
        else lockAt = 0;
      };
      const doLock = () => { lockAt = 0; resets = 0; fallAcc = 0; lock(); };
      const step = (now) => {
        if (over) { draw(); if (particles.length) raf = requestAnimationFrame(step); return; }
        raf = requestAnimationFrame(step);
        const raw = now - (last || now);
        const dt = Math.min(100, raw);
        last = now;
        if (paused) return;
        if (raw < 1000) notePerf(now, raw);   // längere Lücken = Fenster war weg, kein Ruckler
        if (clearing) { if (now >= clearing.until) finishClear(); draw(); return; }
        if (!piece) { draw(); return; }
        handleRepeat(now);
        fallAcc += dt / (soft ? Math.min(gravityMs(), 33) : gravityMs());
        while (fallAcc >= 1) {
          fallAcc -= 1;
          if (!grounded()) { piece.y++; if (soft) score += 1; if (grounded()) lockAt = now + LOCK_MS; }
          else { fallAcc = 0; break; }
        }
        if (grounded()) {
          if (!lockAt) lockAt = now + LOCK_MS;
          if (now >= lockAt) doLock();
        } else lockAt = 0;
        draw();
      };

      // ---- Tasten: eigene Wiederholung statt der Windows-Tastenwiederholung (die wartet ~0,5 s – zu lang bei hohem Tempo)
      const DAS = 150, ARR = 33;
      const held = { left: 0, right: 0 };
      let dir = null, nextRepeat = 0, soft = false;
      const shift = (dx) => {
        if (!piece || hit(piece.cells, piece.x + dx, piece.y)) return false;
        piece.x += dx;
        moved();
        return true;
      };
      const rotate = (cw) => {
        if (!piece || piece.k === 1) return;
        const rot = piece.cells.map(([x, y]) => (cw ? [2 - y, x] : [y, 2 - x]));
        for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]) {
          if (!hit(rot, piece.x + dx, piece.y + dy)) { piece.cells = rot; piece.x += dx; piece.y += dy; moved(); window.SFX.play('rotate'); return; }
        }
      };
      const doHold = () => {
        if (!piece || holdUsed) return;
        const k = piece.k;
        if (hold < 0) { hold = k; spawn(); }
        else { const h2 = hold; hold = k; piece = { k: h2, cells: SHAPES[h2].map(([x, y]) => [x, y]), x: 3, y: 0 }; if (hit(piece.cells, piece.x, piece.y)) return gameOver(); }
        holdUsed = true;
        lockAt = 0; resets = 0; fallAcc = 0;
        window.SFX.play('move');
        drawSide();
      };
      function handleRepeat(now) {
        if (!dir || now < nextRepeat) return;
        let n = 0;
        while (now >= nextRepeat && n < 10) { if (!shift(dir === 'left' ? -1 : 1)) break; nextRepeat += ARR; n++; }
        if (now >= nextRepeat) nextRepeat = now + ARR;
      }
      const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowDown: 'down', s: 'down', S: 'down',
        ArrowUp: 'cw', w: 'cw', W: 'cw', x: 'cw', X: 'cw', z: 'ccw', Z: 'ccw', y: 'ccw', Y: 'ccw', Control: 'ccw', ' ': 'hard',
        c: 'hold', C: 'hold', Shift: 'hold', p: 'pause', P: 'pause', Escape: 'pause' };
      const onDown = (e) => {
        const k = KEYS[e.key];
        if (!k || over || settingsOpen) return;
        e.preventDefault();
        if (e.repeat) return;
        if (k === 'pause') { paused = !paused; bud('pause', paused); if (paused) window.SFX.stopMusic(); else { playMusic(); last = 0; } draw(); return; }
        if (paused || clearing || !piece) return;
        const now = performance.now();
        if (k === 'left' || k === 'right') {
          held[k] = now;
          dir = k;
          if (shift(k === 'left' ? -1 : 1)) window.SFX.play('move');
          nextRepeat = now + DAS;
        }
        if (k === 'down') soft = true;
        if (k === 'cw') rotate(true);
        if (k === 'ccw') rotate(false);
        if (k === 'hold') doHold();
        if (k === 'hard') {
          bud('drop');
          const y0 = piece.y;
          while (!grounded()) { piece.y++; score += 2; }
          const xs = piece.cells.map(([x]) => piece.x + x);
          trail = { x0: Math.min(...xs), x1: Math.max(...xs) + 1, y0, y1: piece.y + Math.max(...piece.cells.map(([, y]) => y)) + 1, until: performance.now() + 160 };
          if (piece.y - y0 > 3) shake();
          doLock();
        }
      };
      const onUp = (e) => {
        const k = KEYS[e.key];
        if (k === 'left' || k === 'right') {
          held[k] = 0;
          const other = k === 'left' ? 'right' : 'left';
          if (dir === k) { dir = held[other] ? other : null; nextRepeat = performance.now() + DAS; }
        }
        if (k === 'down') soft = false;
      };
      const onBlur = () => { dir = null; held.left = held.right = 0; soft = false; };
      document.addEventListener('keydown', onDown);
      document.addEventListener('keyup', onUp);
      window.addEventListener('blur', onBlur);
      const stopKeys = () => {
        document.removeEventListener('keydown', onDown);
        document.removeEventListener('keyup', onUp);
        window.removeEventListener('blur', onBlur);
      };

      // ---------------------------------------------------------------- Einstellungen (Design, Musik, Schalter)
      let settingsOpen = false, pausedBefore = false;
      function preview(id) {
        // kleines Vorschaubild eines Designs: Hintergrund + ein paar Steine
        const keep = look; look = LOOKS[id];
        const saveStar = starBg; starBg = null;
        const cv = document.createElement('canvas');
        cv.width = 6 * 22; cv.height = 4 * 22;
        const g2 = cv.getContext('2d');
        bg(g2, cv.width, cv.height, true);
        const tmp = new Map([...sprites]); sprites.clear();
        const put = (x, y, k) => cell(g2, x, y, k, 22);
        [[0, 3, 4], [1, 3, 4], [2, 3, 4], [2, 2, 4], [3, 3, 0], [4, 3, 0], [5, 3, 0], [3, 2, 2], [4, 2, 2], [4, 1, 2], [5, 2, 5], [5, 1, 5], [0, 2, 1], [1, 2, 1], [0, 1, 1], [1, 1, 1]]
          .forEach(([x, y, k]) => put(x, y, k));
        sprites.clear(); for (const [k2, v] of tmp) sprites.set(k2, v);
        look = keep; starBg = saveStar;
        return cv;
      }
      function openSettings() {
        settingsOpen = true;
        pausedBefore = paused;
        if (!over && !paused) { paused = true; window.SFX.stopMusic(); }
        const close = el('button', 'btn', 'Fertig');
        close.onclick = closeSettings;
        const grid = el('div', 'blk-looks');
        for (const [id, L] of Object.entries(LOOKS)) {
          const b2 = el('button', `blk-look${id === lookId ? ' on' : ''}`);
          b2.append(preview(id), el('span', '', L.name));
          b2.onclick = () => { setLook(id); grid.querySelectorAll('.blk-look').forEach((x) => x.classList.toggle('on', x === b2)); };
          grid.append(b2);
        }
        const toggles = el('div', 'blk-toggles');
        const tog = (key, label) => {
          const l = el('label', 'blk-tog');
          const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = opt[key];
          cb.onchange = () => { opt[key] = cb.checked; setPref(key, cb.checked ? '1' : '0'); draw(); };
          l.append(cb, el('span', '', label));
          return l;
        };
        toggles.append(tog('ghost', 'Geisterstein (zeigt, wo der Stein landet)'), tog('grid', 'Raster im Spielfeld'), tog('pops', 'Einblendungen (TETRIS!, Level …)'), tog('sparks', 'Funken beim Abräumen'), tog('shake', 'Wackeln beim Fallenlassen'), tog('glide', 'Steine gleiten weich (statt Reihe für Reihe)'));
        const music = document.createElement('select');
        for (const [v, t2] of [['a', window.TRACKS.a.name], ['b', window.TRACKS.b.name], ['off', 'Aus']]) { const o = document.createElement('option'); o.value = v; o.textContent = t2; music.append(o); }
        music.value = musicId;
        music.onchange = () => { setPref('music', music.value); musicId = music.value; };
        const ml = el('label', 'blk-tog'); ml.append(el('span', '', 'Musik'), music);
        const capSel = document.createElement('select');
        for (const [v, t2] of [['0', 'wird immer schneller'], ['15', 'ab Level 15 nicht schneller'], ['10', 'ab Level 10 nicht schneller']]) { const o = document.createElement('option'); o.value = v; o.textContent = t2; capSel.append(o); }
        capSel.value = String(opt.cap || '0');
        capSel.onchange = () => { opt.cap = capSel.value; setPref('cap', capSel.value); };
        const cl = el('label', 'blk-tog'); cl.append(el('span', '', 'Tempo'), capSel);
        const report = el('button', 'btn ghost small', '🐞 Problem melden');
        report.onclick = () => {
          const ctx2 = { modul: 'Spiele', spiel: 'Blöcke', design: look.name, gefaehrte: buddyId === 'aus' ? 'keiner' : (window.BlockBuddy && window.BlockBuddy.KINDS[buddyId] ? window.BlockBuddy.KINDS[buddyId].name : buddyId),
            level: level + 1, punkte: score, bildrate: `${perf.fps} Bilder/s`, ruckler: perf.hitches.length,
            jeLevel: Object.entries(perf.byLevel).map(([lv, d]) => `L${lv}: ${Math.round(d.f * 1000 / Math.max(1, d.ms))} B/s, ${d.r} Ruckler, max ${Math.round(d.max)} ms`).join(' | '),
            spielzeit: `${Math.round((performance.now() - perf.started) / 1000)} s`, tempo: `${Math.round(gravityMs())} ms pro Reihe`, tempoGrenze: opt.cap === '0' ? 'keine' : `Level ${opt.cap}`,
            optionen: Object.entries(opt).filter(([, v]) => v === false).map(([k]) => `${k} aus`).join(', ') || 'alles an' };
          if (window.orbit && window.orbit.feedback) window.orbit.feedback(ctx2);
        };
        const pals = el('div', 'blk-pals');
        const palList = ['katze', 'hase', 'pinguin', 'fuchs', 'mimi', 'nori', 'rex', 'kuma', 'aus'];
        for (const id of palList) {
          const b3 = el('button', `blk-pal${id === buddyId ? ' on' : ''}`);
          if (id === 'aus' || !window.BlockBuddy) b3.append(el('i', '', '🚫'), el('span', '', 'Keiner'));
          else {
            const big = document.createElement('canvas');
            window.BlockBuddy.snapshot(big, id, (g2, k, x, y, size) => g2.drawImage(spriteOf(k), x, y, size, size));
            const cv = document.createElement('canvas'); cv.width = 120; cv.height = 130;
            cv.getContext('2d').drawImage(big, 50, 50, 240, 260, 0, 0, 120, 130);   // nur die Figur ausschneiden
            b3.append(cv, el('span', '', window.BlockBuddy.KINDS[id].name));
          }
          b3.onclick = () => { buddyId = id; setPref('buddy', id); startBuddy(); if (buddy) buddy.pause(false); pals.querySelectorAll('.blk-pal').forEach((x) => x.classList.toggle('on', x === b3)); };
          pals.append(b3);
        }
        const box = el('div', 'blk-setbox');
        box.append(el('h3', '', '⚙️ Design & Einstellungen'), el('div', 'blk-cap', 'Design'), grid, el('div', 'blk-cap', 'Spielgefährte (spielt neben dem Spielfeld)'), pals, el('div', 'blk-cap', 'Anzeige & Ton'), toggles, ml, cl, el('div', 'blk-setfoot'));
        const left = el('div', 'blk-footl'); left.append(report, el('span', 'small muted', 'Wird für das nächste Mal gespeichert.'));
        box.lastChild.append(left, close);
        panel.replaceChildren(box);
        panel.classList.remove('hidden');
        close.focus();
      }
      function closeSettings() {
        settingsOpen = false;
        panel.classList.add('hidden');
        if (!over && !pausedBefore) { paused = false; last = 0; playMusic(); }
        draw();
      }
      panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeSettings(); } });
      panel.addEventListener('click', (e) => { if (e.target === panel) closeSettings(); });

      spawn(); showStats(); draw();
      startBuddy();
      playMusic();
      t = setTimeout(() => { raf = requestAnimationFrame(step); }, 700);
      // nur für automatische Tests
      if (window.__ORBIT_TEST) window.__blocks = { get piece() { return piece; }, get lockAt() { return lockAt; }, setLevel: (l) => { level = l; showStats(); }, get field() { return field; }, get score() { return score; }, setScore: (v) => { score = v; showStats(); }, addLines: (n) => { lines += n; }, get buddy() { return buddy; } };
      return () => { if (buddy) buddy.destroy(); clearTimeout(t); cancelAnimationFrame(raf); stopKeys(); over = true; window.SFX.stopMusic(); };
    }
  };
})();
