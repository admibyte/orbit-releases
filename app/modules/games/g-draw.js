// Montagsmaler: Einer zeichnet, die anderen raten im Chat.
(() => {
  const WORDS = ('Apfel Banane Haus Baum Auto Fahrrad Sonne Mond Stern Wolke Regen Schneemann Katze Hund Maus Elefant Giraffe Fisch Vogel ' +
    'Schmetterling Spinne Schnecke Pferd Kuh Schwein Huhn Ente Pinguin Löwe Affe Schlange Krokodil Igel Eule Biene Blume Rose Kaktus ' +
    'Pilz Kerze Lampe Stuhl Tisch Bett Sofa Fernseher Computer Handy Uhr Brille Schlüssel Tür Fenster Treppe Leiter Hammer Schere ' +
    'Gabel Löffel Messer Teller Tasse Flasche Pizza Burger Eis Kuchen Brezel Torte Käse Ei Karotte Tomate Erdbeere Kirsche Zitrone ' +
    'Ananas Melone Birne Traube Hut Mütze Schal Handschuh Schuh Socke Hose Kleid Krone Ring Herz Regenschirm Koffer Rucksack Ball ' +
    'Drachen Rakete Flugzeug Hubschrauber Schiff Boot Zug Bus Traktor Ampel Brücke Burg Kirche Leuchtturm Zelt Berg Vulkan Insel ' +
    'Strand Welle Regenbogen Blitz Schneeflocke Feuer Geist Roboter Pirat Ritter Prinzessin Zauberer Hexe Drache Einhorn Meerjungfrau ' +
    'Gitarre Trommel Klavier Trompete Geschenk Ballon Kamera Buch Brief Zeitung Stift Pinsel Mikrofon Kopfhörer Anker Kompass Karte ' +
    'Schatz Würfel Puzzle Teddy Puppe Schaukel Rutsche Skateboard Fußball Tennis Angel Zahnbürste Seife Badewanne Dusche Toilette ' +
    'Kühlschrank Herd Waschmaschine Staubsauger Besen Gießkanne Schubkarre Zaun Briefkasten Schornstein Iglu Pyramide Ufo Alien ' +
    'Weihnachtsbaum Osterhase Kürbis Nest Spinnennetz Fußabdruck Lupe Glühbirne Batterie Magnet Seil Knochen Zahn Auge Nase Ohr Hand').split(' ');
  const norm = (s) => String(s || '').toLowerCase().trim().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');
  const lev = (a, b) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const DRAW_SECS = 80;

  window.GAMES = window.GAMES || {};
  window.GAMES.draw = {
    name: 'Montagsmaler', icon: '✎', group: 'duell', min: 2, max: 8, desc: 'Zeichnen und raten',
    rules: 'Reihum zeichnet einer ein Wort, die anderen raten im Chat. Je schneller geraten, desto mehr Punkte – auch für den Zeichner.',
    create(players, io) {
      const ps = players.map((p) => ({ id: p.id, name: p.name, score: 0 }));
      const rounds = ps.length <= 3 ? ps.length * 2 : ps.length;
      const pool = WORDS.slice().sort(() => Math.random() - 0.5);
      const g = { round: 0, drawer: -1, phase: 'choose', choices: [], word: '', ends: 0, guessed: {}, over: null, msg: '', timers: [], hints: [] };
      const p = (id) => ps.find((x) => x.id === id);
      const clearT = () => { g.timers.forEach((t) => io.cancel(t)); g.timers = []; };

      function nextRound() {
        clearT();
        if (g.round >= rounds) {
          const w = ps.slice().sort((a, b) => b.score - a.score)[0];
          g.over = `🏆 ${w.name} gewinnt mit ${w.score} Punkten!`;
          return;
        }
        g.round++;
        g.drawer = (g.drawer + 1) % ps.length;
        g.phase = 'choose';
        g.choices = pool.splice(0, 3);
        g.guessed = {};
        g.hints = [];
        g.msg = `${ps[g.drawer].name} sucht ein Wort aus …`;
        io.event({ clear: true });
        g.timers.push(io.after(15000, () => { if (g.phase === 'choose') pick(g.choices[0]); }));
      }

      function pick(word) {
        clearT();
        g.word = word;
        g.phase = 'draw';
        g.ends = Date.now() + DRAW_SECS * 1000;
        g.msg = `${ps[g.drawer].name} zeichnet`;
        const letters = [...word].map((_, i) => i).sort(() => Math.random() - 0.5);
        g.timers.push(io.after(DRAW_SECS * 500, () => { g.hints.push(letters[0]); }));
        g.timers.push(io.after(DRAW_SECS * 750, () => { if (word.length > 4) g.hints.push(letters[1]); }));
        g.timers.push(io.after(DRAW_SECS * 1000, endRound));
      }

      function endRound() {
        if (g.phase !== 'draw') return;
        clearT();
        g.phase = 'reveal';
        const n = Object.keys(g.guessed).length;
        g.msg = `Das Wort war „${g.word}“ – ${n ? `${n} hat/haben es erraten` : 'niemand hat es erraten'}`;
        g.timers.push(io.after(5000, nextRound));
      }

      io.after(500, nextRound);
      return {
        act(pid, a) {
          const me = p(pid);
          if (!me || g.over) return;
          const isDrawer = ps[g.drawer] === me;
          if (a.type === 'pick') {
            if (!isDrawer || g.phase !== 'choose' || !g.choices.includes(a.word)) throw new Error('Geht gerade nicht.');
            return pick(a.word);
          }
          if (a.type === 'stroke' || a.type === 'clear') {
            if (!isDrawer || g.phase !== 'draw') return;
            if (a.type === 'clear') return io.event({ clear: true });
            const s = a.s || {};
            if (!Array.isArray(s.pts) || s.pts.length > 400) return;
            return io.event({ stroke: { pts: s.pts.map(([x, y]) => [Math.max(0, Math.min(1, +x)), Math.max(0, Math.min(1, +y))]), c: String(s.c || '#000').slice(0, 9), w: Math.max(1, Math.min(40, +s.w || 4)) }, from: pid });
          }
          if (a.type === 'guess') {
            const text = String(a.text || '').slice(0, 60).trim();
            if (!text) return;
            if (g.phase !== 'draw' || isDrawer || g.guessed[pid]) return io.event({ chat: { name: me.name, text } });
            if (norm(text) === norm(g.word)) {
              const left = Math.max(0, (g.ends - Date.now()) / 1000);
              const pts = 50 + Math.round(left * 1.5);
              me.score += pts;
              ps[g.drawer].score += 25;
              g.guessed[pid] = pts;
              io.event({ chat: { name: me.name, correct: true } });
              if (ps.every((x, i) => i === g.drawer || g.guessed[x.id])) endRound();
              return;
            }
            if (lev(norm(text), norm(g.word)) === 1) io.event({ close: text }, pid);
            io.event({ chat: { name: me.name, text } });
          }
        },
        leave(pid) {
          const i = ps.findIndex((x) => x.id === pid);
          if (i < 0) return;
          const wasDrawer = i === g.drawer;
          ps.splice(i, 1);
          if (ps.length < 2) { clearT(); g.over = 'Alle anderen sind weg.'; return; }
          if (i < g.drawer) g.drawer--;
          if (wasDrawer) { g.drawer--; g.phase = 'draw'; endRound(); }
        },
        view(pid) {
          const isDrawer = ps[g.drawer] && ps[g.drawer].id === pid;
          const knows = isDrawer || g.guessed[pid] || g.phase === 'reveal';
          return {
            round: g.round, rounds, phase: g.phase, msg: g.msg, over: g.over,
            drawer: ps[g.drawer] ? ps[g.drawer].id : null,
            choices: isDrawer && g.phase === 'choose' ? g.choices : null,
            word: knows ? g.word : [...g.word].map((ch, i) => (g.hints.includes(i) ? ch : ch === ' ' ? ' ' : '_')).join(''),
            left: g.phase === 'draw' ? Math.max(0, Math.round((g.ends - Date.now()) / 1000)) : 0,
            players: ps.map((x) => ({ id: x.id, name: x.name, score: x.score, guessed: Boolean(g.guessed[x.id]) }))
          };
        }
      };
    },

    render(root, v, ctx) {
      const el = window.el;
      const st = (this._st = this._st || {});
      let canvas = root.querySelector('canvas');
      if (!canvas) {
        root.replaceChildren();
        const wrap = el('div', 'drawwrap');
        const left = el('div', 'drawleft');
        const head = el('div', 'drawhead');
        head.append(el('span', 'dword', ''), el('span', 'dtime', ''), el('span', 'dinfo muted', ''));
        canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 640;
        const tools = el('div', 'tools');
        left.append(head, canvas, tools);
        const right = el('div', 'drawright');
        right.append(el('div', 'dplayers'), el('div', 'chat'));
        const form = el('form', 'chatform');
        const input = el('input');
        input.placeholder = 'Raten …';
        input.maxLength = 60;
        form.append(input);
        form.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) ctx.act({ type: 'guess', text: input.value }); input.value = ''; };
        right.append(form);
        wrap.append(left, right);
        root.append(wrap);
        st.color = '#111111';
        st.width = 6;
        for (const c of ['#111111', '#e11d48', '#f97316', '#facc15', '#22c55e', '#0ea5e9', '#6366f1', '#a855f7', '#8b5a2b', '#ffffff']) {
          const b = el('button', 'swatchbtn');
          b.style.background = c;
          b.onclick = () => { st.color = c; tools.querySelectorAll('.swatchbtn').forEach((x) => x.classList.toggle('sel', x === b)); };
          if (c === st.color) b.classList.add('sel');
          tools.append(b);
        }
        for (const [w, label] of [[3, 'dünn'], [6, 'mittel'], [14, 'dick'], [34, 'sehr dick']]) {
          const b = el('button', 'btn ghost small', label);
          b.onclick = () => (st.width = w);
          tools.append(b);
        }
        const clr = el('button', 'btn ghost small', '🗑 Alles löschen');
        clr.onclick = () => ctx.act({ type: 'clear' });
        tools.append(clr);
        const g2 = canvas.getContext('2d');
        g2.lineCap = 'round';
        g2.lineJoin = 'round';
        let cur = null;
        let flushT = null;
        const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
        const flush = () => {
          if (cur && cur.pts.length > 1) { ctx.act({ type: 'stroke', s: cur }); cur = { ...cur, pts: [cur.pts[cur.pts.length - 1]] }; }
        };
        canvas.addEventListener('pointerdown', (e) => {
          if (!st.canDraw) return;
          canvas.setPointerCapture(e.pointerId);
          cur = { pts: [pos(e)], c: st.color, w: st.width };
          flushT = setInterval(flush, 60);
        });
        canvas.addEventListener('pointermove', (e) => {
          if (!cur) return;
          const p = pos(e);
          const last = cur.pts[cur.pts.length - 1];
          this.stroke(canvas, { pts: [last, p], c: cur.c, w: cur.w });
          cur.pts.push(p);
        });
        const up = () => { if (!cur) return; if (cur.pts.length === 1) cur.pts.push([cur.pts[0][0] + 0.001, cur.pts[0][1]]); flush(); cur = null; clearInterval(flushT); };
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointerleave', up);
        st.tools = tools;
      }
      st.canDraw = v.drawer === ctx.me && v.phase === 'draw';
      st.tools.classList.toggle('hidden', !st.canDraw);
      canvas.classList.toggle('drawing', st.canDraw);
      root.querySelector('.dword').textContent = v.phase === 'choose' ? '' : v.word.split('').join(' ');
      const info = root.querySelector('.dinfo');
      info.textContent = `Runde ${v.round}/${v.rounds} · ${v.msg}`;
      clearInterval(st.timer);
      const tEl = root.querySelector('.dtime');
      if (v.left) {
        const until = Date.now() + v.left * 1000;
        const tick = () => { tEl.textContent = `⏱ ${Math.max(0, Math.round((until - Date.now()) / 1000))}s`; };
        tick();
        st.timer = setInterval(tick, 500);
      } else tEl.textContent = '';
      // Wortwahl
      let choose = root.querySelector('.choose');
      if (v.choices) {
        if (!choose) {
          choose = el('div', 'choose');
          choose.append(el('div', '', 'Was möchtest du zeichnen?'));
          for (const w of v.choices) { const b = el('button', 'btn', w); b.onclick = () => ctx.act({ type: 'pick', word: w }); choose.append(b); }
          root.querySelector('.drawleft').append(choose);
        }
      } else if (choose) choose.remove();
      root.querySelector('.dplayers').replaceChildren(...v.players.map((p) => {
        const d = el('div', `dp${p.id === v.drawer ? ' drawer' : ''}${p.guessed ? ' ok' : ''}`);
        d.append(el('b', '', p.name + (p.id === v.drawer ? ' ✎' : p.guessed ? ' ✓' : '')), el('span', '', String(p.score)));
        return d;
      }));
      const input = root.querySelector('.chatform input');
      input.disabled = v.drawer === ctx.me && v.phase === 'draw';
      input.placeholder = input.disabled ? 'Du zeichnest gerade' : 'Raten …';
    },

    sound(p, v, ctx, play) {
      if (v.phase === 'reveal' && p.phase !== 'reveal') play('score');
      if (v.phase === 'draw' && p.phase !== 'draw') play('go');
    },

    stroke(canvas, s) {
      const g2 = canvas.getContext('2d');
      g2.strokeStyle = s.c;
      g2.lineWidth = s.w * (canvas.width / 1000);
      g2.lineCap = 'round';
      g2.lineJoin = 'round';
      g2.beginPath();
      s.pts.forEach(([x, y], i) => (i ? g2.lineTo(x * canvas.width, y * canvas.height) : g2.moveTo(x * canvas.width, y * canvas.height)));
      g2.stroke();
    },

    event(root, e, ctx) {
      const el = window.el;
      const canvas = root.querySelector('canvas');
      if (e.clear && canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      if (e.stroke && canvas && e.from !== ctx.me) this.stroke(canvas, e.stroke);
      const chat = root.querySelector('.chat');
      if (e.chat && e.chat.correct) window.SFX.play('correct');
      if (e.clear) window.SFX.play('flip');
      if (e.chat && chat) {
        const line = el('div', e.chat.correct ? 'cl ok' : 'cl');
        if (e.chat.correct) line.textContent = `✓ ${e.chat.name} hat es erraten!`;
        else line.append(el('b', '', e.chat.name + ': '), document.createTextNode(e.chat.text));
        chat.append(line);
        chat.scrollTop = chat.scrollHeight;
      }
      if (e.close) ctx.toast(`„${e.close}“ ist ganz nah dran!`);
    }
  };
})();
