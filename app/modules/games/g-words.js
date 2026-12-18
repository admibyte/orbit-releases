// Wort-Duell: Alle raten dasselbe Wort mit 5 Buchstaben (6 Versuche). Wer es schneller schafft, bekommt mehr Punkte.
(() => {
  const WORDS = ('APFEL ABEND ACKER ADLER AFFEN AKTIE ALARM ALTER AMPEL ANGEL ANGST ARENA ATLAS BACKE BANDE BAUCH BAUER BEERE BIENE BIRNE BLATT BLECH BLICK BLITZ BLUME BLUSE BODEN BOMBE BONUS BOOTE BRAND BRAUT BREIT BRETT BRIEF BRILLE BROTE BRUST BUCHE BUDEN CHAOS CREME DACHS DAMEN DAMPF DATEI DATUM DAUER DECKE DEICH DICHT DIELE DINGE DOSEN DRAHT DRAMA DRECK DREHT DRUCK DUELL DUNST DURST EBENE ECHSE EICHE EIMER EISEN ELFEN ENKEL ENTEN ERBSE ERDEN ESSEN ESSIG ETAGE EULEN FABEL FADEN FAHNE FALKE FALLE FARBE FASER FAUST FEDER FEIER FEILE FELGE FERNE FEUER FIBEL FILME FIRMA FISCH FLAGGE FLOSS FLUCH FLUGS FLUSS FOLIE FORUM FRAGE FREIE FROSCH FRUST FUCHS GABEL GARTEN GASSE GEIST GELEE GERTE GICHT GIEBEL GLANZ GLOBUS GNADE GRIFF GRUBE GRUSS GUNST GURKE GURTE HAFEN HAGEL HALLE HALME HAUBE HAUFE HEBEL HECHT HEFTE HERDE HIRSE HONIG HOTEL HUMOR HUNDE HUPEN INSEL JACKE JAHRE JUBEL KABEL KAKAO KAMEL KAMIN KANAL KANNE KANTE KARTE KASSE KATER KATZE KEGEL KEKSE KELLE KERNE KERZE KETTE KEULE KIOSK KISTE KLANG KLAUE KLEID KLIMA KLOTZ KNALL KNAUF KNOPF KOBRA KOFFER KOHLE KRAFT KRAGEN KRANZ KREBS KREIS KREUZ KRIEG KRONE KUGEL KURVE LACHE LAGER LAMPE LANZE LARVE LASER LAUNE LEBEN LEDER LEHRE LEINE LESER LICHT LIEBE LILIE LINIE LISTE LOBEN LOTSE LUCHS LUNGE MAGEN MAIBAUM MAKEL MALER MANTEL MARKT MASKE MAUER MEISE MELDE MENGE MESSE METER MIETE MILCH MINZE MOTOR MOTTE MUSIK MUTIG NABEL NACHT NADEL NAGEL NARBE NEBEL NELKE NOTIZ NUDEL OBERE OCHSE OHREN OLIVE ONKEL OPFER ORDEN ORGEL PALME PANDA PANNE PAPST PARKS PASTA PAUSE PEDAL PERLE PFAHL PFERD PFLUG PILOT PINIE PISTE PIZZA PLATZ POKAL PREIS PRINZ PROBE PUDEL PUPPE QUARK RABEN RADAR RAHMEN RAUCH RAUPE REGAL REGEN REIHE REISE RIEGEL RINDE RINGE ROBBE ROMAN ROSEN RUDER RUFEN SAHNE SALAT SALBE SAMEN SATTEL SAUNA SCHAL SCHAF SEIFE SENKE SESSEL SIRUP SOCKE SONNE SORTE SPATZ SPECK SPIEL SPITZ SPORT STAHL STALL STAMM STARK STAUB STEIN STERN STIEL STIFT STIRN STOFF STORCH STROM STUHL STURM SUPPE TAFEL TANTE TASSE TASTE TAUBE TEICH TELLER TENOR THEMA TIGER TISCH TOAST TONNE TORTE TRAUM TREUE TRUHE TULPE TURBO UNTER URLAUB VATER VILLA VOGEL WAAGE WAFFE WAGEN WANNE WANZE WEIDE WEIHE WELLE WERFT WESPE WETTE WIESE WINDE WOCHE WOLKE WOLLE WURST ZANGE ZEBRA ZECKE ZEILE ZIEGE ZONEN ZUCHT ZUNGE').split(' ').filter((w) => /^[A-Z]{5}$/.test(w));
  const colors = (guess, word) => {
    const res = Array(5).fill('x');
    const rest = {};
    for (let i = 0; i < 5; i++) { if (guess[i] === word[i]) res[i] = 'g'; else rest[word[i]] = (rest[word[i]] || 0) + 1; }
    for (let i = 0; i < 5; i++) if (res[i] !== 'g' && rest[guess[i]]) { res[i] = 'y'; rest[guess[i]]--; }
    return res.join('');
  };

  window.GAMES = window.GAMES || {};
  window.GAMES.words = {
    name: 'Wort-Duell', icon: 'W', group: 'duell', min: 1, max: 6, desc: 'Errate das Wort mit 5 Buchstaben',
    rules: 'Alle raten dasselbe Wort, 6 Versuche. Grün = richtiger Buchstabe am richtigen Platz, Gelb = kommt vor, aber woanders. 3 Runden – wer schneller ist, bekommt mehr Punkte.',
    create(players, io) {
      const ps = players.map((p) => ({ id: p.id, name: p.name, score: 0, rows: [], solved: false }));
      const pool = WORDS.slice().sort(() => Math.random() - 0.5);
      const g = { round: 0, word: '', phase: 'play', over: null, msg: '', firstSolved: false, t: null };
      function next() {
        if (g.round >= 3) {
          const w = ps.slice().sort((a, b) => b.score - a.score)[0];
          g.over = ps.length > 1 ? `🏆 ${w.name} gewinnt mit ${w.score} Punkten!` : `Fertig – ${w.score} Punkte!`;
          return;
        }
        g.round++;
        g.word = pool.pop();
        g.phase = 'play';
        g.firstSolved = false;
        g.msg = `Runde ${g.round}/3`;
        for (const p of ps) { p.rows = []; p.solved = false; }
        g.t = io.after(180000, reveal);
      }
      function reveal() {
        if (g.phase !== 'play') return;
        io.cancel(g.t);
        g.phase = 'reveal';
        g.msg = `Das Wort war ${g.word}`;
        io.after(5000, next);
      }
      next();
      return {
        act(pid, a) {
          const p = ps.find((x) => x.id === pid);
          if (!p || g.phase !== 'play' || g.over) throw new Error('Gerade nicht.');
          if (p.solved || p.rows.length >= 6) throw new Error('Du bist in dieser Runde fertig.');
          const w = String(a.word || '').toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE');
          if (!/^[A-Z]{5}$/.test(w)) throw new Error('Bitte genau 5 Buchstaben.');
          const c = colors(w, g.word);
          p.rows.push({ w, c });
          if (c === 'ggggg') {
            p.solved = true;
            const pts = (7 - p.rows.length) * 10 + (g.firstSolved ? 0 : 20);
            g.firstSolved = true;
            p.score += pts;
            io.event({ solved: p.name, tries: p.rows.length });
          }
          if (ps.every((x) => x.solved || x.rows.length >= 6)) reveal();
        },
        leave(pid) { const i = ps.findIndex((x) => x.id === pid); if (i >= 0) ps.splice(i, 1); if (!ps.length) g.over = 'Ende'; else if (g.phase === 'play' && ps.every((x) => x.solved || x.rows.length >= 6)) reveal(); },
        view(pid) {
          return {
            round: g.round, phase: g.phase, msg: g.msg, over: g.over,
            players: ps.map((p) => ({
              id: p.id, name: p.name, score: p.score, solved: p.solved,
              rows: p.rows.map((r) => (p.id === pid || g.phase === 'reveal' ? r : { w: '', c: r.c }))
            }))
          };
        }
      };
    },
    render(root, v, ctx) {
      const el = window.el;
      const st = (this._st = this._st || { input: '', round: 0 });
      if (st.round !== v.round) { st.input = ''; st.round = v.round; }
      const me = v.players.find((p) => p.id === ctx.me);
      const done = !me || me.solved || me.rows.length >= 6 || v.phase !== 'play';
      root.replaceChildren();
      const head = el('div', 'actions');
      head.append(el('b', '', v.msg));
      root.append(head);
      const boards = el('div', 'wboards');
      const grid = (p, mine) => {
        const box = el('div', `wbox${mine ? ' mine' : ''}`);
        box.append(el('div', 'small', `${p.name} · ${p.score} Pkt${p.solved ? ' ✓' : ''}`));
        const g = el('div', 'wgrid');
        for (let r = 0; r < 6; r++) {
          const row = p.rows[r];
          for (let i = 0; i < 5; i++) {
            const ch = row ? row.w[i] || '' : mine && r === p.rows.length && !done ? st.input[i] || '' : '';
            g.append(el('div', `wcell ${row ? row.c[i] : ''}`, ch));
          }
        }
        box.append(g);
        return box;
      };
      if (me) boards.append(grid(me, true));
      const others = el('div', 'wothers');
      for (const p of v.players) if (p.id !== ctx.me) others.append(grid(p, false));
      boards.append(others);
      root.append(boards);
      // Tastatur
      const used = {};
      if (me) for (const r of me.rows) [...r.w].forEach((ch, i) => { const c = r.c[i]; if (used[ch] !== 'g') used[ch] = c === 'g' ? 'g' : used[ch] === 'y' ? 'y' : c; });
      const kb = el('div', 'kb');
      const press = (k) => {
        if (done) return;
        if (k === '⌫') st.input = st.input.slice(0, -1);
        else if (k === '↵') { if (st.input.length === 5) { ctx.act({ word: st.input }); st.input = ''; return; } }
        else if (st.input.length < 5) { st.input += k; window.SFX.play('type'); }
        this.render(root, v, ctx);
      };
      for (const line of ['QWERTZUIOP', 'ASDFGHJKL', '↵YXCVBNM⌫']) {
        const row = el('div', 'kbrow');
        for (const k of line) { const b = el('button', `key ${used[k] || ''}`, k); b.onclick = () => press(k); row.append(b); }
        kb.append(row);
      }
      root.append(kb);
      st.press = press;
      if (!st.keyHooked) {
        st.keyHooked = true;
        document.addEventListener('keydown', (e) => {
          if (!document.querySelector('.g-words') || !st.press) return;
          if (e.target.tagName === 'INPUT') return;
          const k = e.key.toUpperCase();
          if (k === 'BACKSPACE') st.press('⌫');
          else if (k === 'ENTER') st.press('↵');
          else if (/^[A-Z]$/.test(k)) st.press(k);
        });
      }
    },
    event(_root, e, ctx) { if (e.solved) { window.SFX.play('beep'); ctx.toast(`${e.solved} hat es in ${e.tries} Versuchen geschafft!`); } },
    sound(p, v, ctx, play) {
      const me = v.players.find((x) => x.id === ctx.me), pm = p.players.find((x) => x.id === ctx.me);
      if (me && pm && me.rows.length > pm.rows.length) play(me.rows[me.rows.length - 1].c === 'ggggg' ? 'correct' : 'score');
      if (v.round !== p.round) play('go');
    },
    _test: { colors, WORDS }
  };
})();
