// Handy-Ergänzungen für die PC-Seiten: Zurück-Knopf im Treffpunkt, Touch-Steuerung für Solo-Spiele.
(() => {
  const $ = (s) => document.querySelector(s);
  const page = location.pathname.split('/').pop();
  const root = document.documentElement;
  const on = (ch, fn) => window.orbit && window.orbit.on(ch, fn);

  // ================================================================ Treffpunkt: Liste <-> Chat
  if (page === 'meet.html') {
    const head = $('#chatHead');
    const back = document.createElement('button');
    back.className = 'btn ghost back';
    back.textContent = '‹';
    back.title = 'Zurück';
    head.prepend(back);
    const setChat = (v) => {
      root.classList.toggle('in-chat', v);
      window.orbit.invoke('meet:view', v).catch(() => {});
    };
    back.onclick = () => setChat(false);
    // Sobald ein Chat geöffnet wird (Liste, neue Gruppe, Hinweis angetippt …), zur Chat-Ansicht wechseln
    new MutationObserver(() => { if (!head.classList.contains('hidden')) setChat(true); }).observe($('#who'), { childList: true, subtree: true, characterData: true });
    // Nachricht antippen = Kopieren/Löschen einblenden (statt Maus-drüber wie am PC)
    $('#msgs').addEventListener('click', (e) => {
      if (e.target.closest('.mtools, a, img, .btn')) return;
      const m = e.target.closest('.m');
      document.querySelectorAll('.m.tools').forEach((x) => { if (x !== m) x.classList.remove('tools'); });
      if (m && e.target.closest('.bubble')) m.classList.toggle('tools');
    });
    on('web:back', () => {
      if (!$('#viewer').classList.contains('hidden')) return $('#viewerClose').click();
      if (!$('#overlay').classList.contains('hidden')) return $('#overlay').classList.add('hidden');
      if (root.classList.contains('in-chat')) setChat(false);
    });
  }

  // ================================================================ Spiele: Touch-Steuerung
  if (page === 'games.html') {
    on('web:back', () => { const b = $('#back'); if (b && !b.classList.contains('hidden')) b.click(); });
    const key = (type, k) => document.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));
    const btn = (cls, label, k, hold, sub) => {
      const b = document.createElement('button');
      b.className = cls;
      b.innerHTML = '';
      b.append(label);
      if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
      let rep = 0;
      const down = (e) => {
        e.preventDefault();
        b.classList.add('down');
        if (navigator.vibrate) navigator.vibrate(8);
        key('keydown', k);
        if (hold === 'repeat') { clearInterval(rep); rep = setInterval(() => key('keydown', k), 120); }
      };
      const up = (e) => {
        if (e) e.preventDefault();
        if (!b.classList.contains('down')) return;
        b.classList.remove('down');
        clearInterval(rep);
        key('keyup', k);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      return b;
    };

    const pad = document.createElement('div');
    pad.className = 'pad hidden';
    document.body.append(pad);
    let mode = '';
    function build(m) {
      if (m === mode) return;
      mode = m;
      pad.replaceChildren();
      pad.className = 'pad';
      if (m === 'blocks') {
        // Tetris: links/rechts/runter gedrückt halten gleitet (wie die Tasten am PC)
        pad.append(
          btn('', '⟲', 'z'), btn('', '◀', 'ArrowLeft', true), btn('', '▼', 'ArrowDown', true), btn('', '▶', 'ArrowRight', true), btn('', '⟳', 'ArrowUp'),
          btn('', '⇄', 'c', false, 'Halten'), btn('', '⤓', ' ', false, 'Fallen lassen'), btn('', '⏸', 'p', false, 'Pause')
        );
        const [, , , , , hold, drop, pause] = pad.children;
        hold.style.gridColumn = '1'; drop.style.gridColumn = '2 / span 3'; pause.style.gridColumn = '5';
      } else if (m === 'arrows') {
        pad.classList.add('arrows');
        pad.append(btn('up', '▲', 'ArrowUp'), btn('l', '◀', 'ArrowLeft'), btn('d', '▼', 'ArrowDown'), btn('r', '▶', 'ArrowRight'));
      } else pad.className = 'pad hidden';
    }
    const SOLO = { 'Blöcke': 'blocks', Snake: 'arrows', 2048: 'arrows' };
    const update = () => {
      const playing = !$('#play').classList.contains('hidden');
      build(playing ? SOLO[$('#title').textContent.trim()] || '' : '');
    };
    new MutationObserver(update).observe($('#play'), { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(update).observe($('#title'), { childList: true, characterData: true, subtree: true });

    // Wischen auf dem Spielfeld (Snake, 2048) und Tippen aufs Tetris-Feld = drehen
    let sx = 0, sy = 0, st = 0;
    const board = $('#board');
    board.addEventListener('touchstart', (e) => { if (!mode) return; const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
    board.addEventListener('touchend', (e) => {
      if (!mode) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) {
        if (mode === 'blocks' && Date.now() - st < 300 && e.target.closest('.blk-well')) { key('keydown', 'ArrowUp'); key('keyup', 'ArrowUp'); }
        return;
      }
      if (mode !== 'arrows') return;
      const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp');
      key('keydown', k); key('keyup', k);
    }, { passive: true });
    board.addEventListener('touchmove', (e) => { if (mode === 'arrows') e.preventDefault(); }, { passive: false });
  }
})();
