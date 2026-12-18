// Spielgefährte für Blöcke: eine kleine, eigene Figur neben dem Spielfeld,
// die mit Steinen spielt und auf das Spiel reagiert. Alles wird live gezeichnet.
(() => {
  const KINDS = {
    // Tiere
    katze: { name: 'Mochi', body: '#fff7ed', shade: '#fcd9b6', ear: '#fbcfe8', line: '#7c4a2d' },
    hase: { name: 'Hoppel', body: '#ede9fe', shade: '#c4b5fd', ear: '#fbcfe8', line: '#4c3d7a' },
    pinguin: { name: 'Pingu', body: '#3b4a66', shade: '#1e293b', ear: '#1e293b', line: '#0b1020', belly: '#f8fafc' },
    fuchs: { name: 'Flocke', body: '#fdba74', shade: '#f97316', ear: '#fff7ed', line: '#7c2d12', belly: '#fff7ed' },
    // kleine Menschen in Kostümen
    mimi: { name: 'Mimi', human: 'hase', hood: '#fdfcff', shade: '#ddd6fe', inner: '#f9a8d4', hair: '#7a4a2e', skin: '#ffe6d5', iris: '#8b5cf6', line: '#5b3a29' },
    nori: { name: 'Nori', human: 'katze', hood: '#55557a', shade: '#33334d', inner: '#f9a8d4', hair: '#f3c98b', skin: '#ffe6d5', iris: '#0ea5e9', line: '#5b3a29' },
    rex: { name: 'Rex', human: 'dino', hood: '#5ad17f', shade: '#22a04b', inner: '#fde047', hair: '#e8641b', skin: '#ffe2cc', iris: '#16a34a', line: '#5b3a29' },
    kuma: { name: 'Kuma', human: 'baer', hood: '#b9875a', shade: '#8a5a35', inner: '#f5d7b5', hair: '#2b2b3a', skin: '#ffe6d5', iris: '#b45309', line: '#4a2e1c' }
  };

  const rnd = (a, b) => a + Math.random() * (b - a);

  function Buddy(canvas, { block, kind = 'katze', still = false }) {
    const g = canvas.getContext('2d');
    const W = 170, H = 170, GROUND = 150;
    canvas.width = W * 2; canvas.height = H * 2;
    let K = KINDS[kind] || KINDS.katze;
    let raf = 0, alive = true;
    const t0 = performance.now();

    // Zustand
    let mood = 'idle', moodUntil = 0;   // idle | happy | wow | level | sad | sleep | flinch | worried | angry
    let worried = false, sleeping = false, isOver = false;
    let lookX = 0, lookTarget = 0;
    let blinkAt = performance.now() + 2000, blinkUntil = 0;
    let jump = null;                     // { start, dur, h, spin }
    let act = null, nextAct = performance.now() + (still ? 1e12 : 2500);
    const props = [];                    // Steine des Türmchens
    const fx = [];                       // Herzen, Sterne, Zz, Tränen, Dampf

    const setMood = (m, ms) => { mood = m; moodUntil = performance.now() + ms; };
    const doJump = (h, dur, spin = false) => { jump = { start: performance.now(), dur, h, spin }; };
    const burst = (type, n, x = 85, y = 80) => {
      for (let i = 0; i < n; i++) fx.push({ type, x: x + rnd(-30, 30), y: y + rnd(-10, 10), vx: rnd(-0.6, 0.6), vy: rnd(-1.6, -0.6), life: 1, rot: rnd(0, 6), k: Math.floor(rnd(0, 7)) });
    };

    // ---------------------------------------------------------------- Spielen (wenn nichts los ist)
    function startActivity(now, forced) {
      const kinds = K.human ? ['stack', 'stack', 'juggle', 'stack', 'hug', 'peek'] : ['juggle', 'stack', 'hug', 'juggle', 'stack', 'peek'];
      const type = forced || kinds[Math.floor(Math.random() * kinds.length)];
      props.length = 0;
      if (type === 'juggle') act = { type, start: now, end: now + 5200, k: Math.floor(rnd(0, 7)) };
      if (type === 'hug') act = { type, start: now, end: now + 4500 };
      if (type === 'peek') act = { type, start: now, end: now + 3000 };
      if (type === 'stack') {
        // Menschen bauen höher – und meistens fällt der Turm um 😤
        const n = K.human ? 4 + Math.floor(rnd(0, 2)) : 3;
        act = { type, start: now, end: now + 60000, side: Math.random() < 0.5 ? -1 : 1, n, placed: 0, phase: 'build', at: now + 500, falls: K.human ? Math.random() < 0.72 : true };
      }
    }

    function updateStack(now) {
      const tx = 85 + act.side * 50;
      const topY = (i) => GROUND - 8 - i * 16;
      if (act.phase === 'build' && now > act.at) {
        if (act.placed < act.n) {
          const i = act.placed++;
          const k = Math.floor(rnd(0, 7));
          if (K.human) props.push({ k, i, state: 'fly', t0: now, fx0: 85 + act.side * 18, fy0: GROUND - 58, x: 0, y: 0, rot: 0, a: 1 });
          else props.push({ k, i, state: 'drop', x: tx, y: 20, vy: 0, rot: 0, a: 1 });
          act.carry = now + 380;
          act.at = now + (K.human ? 950 : 900);
        } else if (props.every((p) => p.state === 'rest')) { act.phase = 'wobble'; act.at = now + 1100; }
      }
      if (act.phase === 'wobble' && now > act.at) {
        if (act.falls) {
          act.phase = 'fallen'; act.at = now + 3200;
          for (const pr of props) { pr.state = 'fall'; pr.vx = act.side * rnd(0.8, 2.4) * (0.5 + pr.i * 0.3); pr.vy = rnd(-3, -1); pr.vr = act.side * rnd(0.06, 0.2); }
          setTimeout(() => {
            if (!act || act.phase !== 'fallen') return;
            if (K.human) { setMood('angry', 2300); fx.push({ type: 'puff', x: 85, y: 58, vx: -0.3, vy: -0.6, life: 1 }, { type: 'puff', x: 92, y: 56, vx: 0.4, vy: -0.7, life: 1 }); }
            else setMood('happy', 600);
          }, 350);
        } else {
          act.phase = 'proud'; act.at = now + 2200;
          setMood('happy', 1400); burst('star', 3, tx, topY(act.n) - 10);
        }
      }
      if ((act.phase === 'fallen' || act.phase === 'proud') && now > act.at) { act.phase = 'fade'; act.at = now + 500; }
      if (act.phase === 'fade') { for (const pr of props) pr.a = Math.max(0, (act.at - now) / 500); if (now > act.at) act.end = 0; }

      for (const pr of props) {
        if (pr.state === 'fly') {
          // vom Arm in hohem Bogen oben auf den Turm
          const p = Math.min(1, (now - pr.t0) / 380);
          const ty2 = topY(pr.i);
          pr.x = pr.fx0 + (tx - pr.fx0) * p;
          pr.y = pr.fy0 + (ty2 - pr.fy0) * p - Math.sin(p * Math.PI) * 26;
          pr.rot = (1 - p) * act.side * 1.2;
          if (p >= 1) { pr.state = 'rest'; pr.rot = 0; }
        } else if (pr.state === 'drop') {
          pr.vy += 0.5; pr.y += pr.vy;
          if (pr.y >= topY(pr.i)) { pr.y = topY(pr.i); pr.state = 'rest'; }
        } else if (pr.state === 'fall') {
          pr.vy += 0.4; pr.x += pr.vx; pr.y += pr.vy; pr.rot += pr.vr;
          if (pr.y > GROUND - 8) { pr.y = GROUND - 8; pr.vy *= -0.35; pr.vx *= 0.7; pr.vr *= 0.6; }
          if (pr.x < 10 || pr.x > W - 10) { pr.x = Math.max(10, Math.min(W - 10, pr.x)); pr.vx *= -0.5; }
        }
        let rot = pr.rot, dx = 0;
        if (act.phase === 'wobble' && pr.state === 'rest') {
          // wackelt bedrohlich – je höher, desto mehr
          const w = Math.sin((now - act.start) / 70) * (act.falls ? 0.06 : 0.035) * pr.i;
          rot += w; dx = w * 14 * pr.i;
        }
        g.globalAlpha = pr.a;
        drawBlock(pr.k, pr.x + dx, pr.y, 16, rot);
        g.globalAlpha = 1;
      }
      if (act.phase === 'wobble') lookTarget = act.side;
      else lookTarget = act.side * 0.8;
    }

    // ---------------------------------------------------------------- Zeichnen
    function blob(x, y, w, h) { g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); }
    function rrect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function drawBlock(k, x, y, size, rot = 0) {
      g.save(); g.translate(x, y); g.rotate(rot);
      block(g, k, -size / 2, -size / 2, size);
      g.restore();
    }
    const SH = [[[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1], [2, 1]], [[0, 0], [0, 1], [1, 1], [2, 1]], [[2, 0], [0, 1], [1, 1], [2, 1]], [[1, 0], [2, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]]];
    function drawTetro(k, x, y, size, rot) {
      const S = SH[k];
      const cx = Math.max(...S.map((p) => p[0])) / 2 + 0.5, cy = Math.max(...S.map((p) => p[1])) / 2 + 0.5;
      g.save(); g.translate(x, y); g.rotate(rot);
      for (const [px, py] of S) block(g, k, (px - cx) * size, (py - cy) * size, size);
      g.restore();
    }
    const star = (r1, r2) => { g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? r2 : r1; g.lineTo(Math.cos(j * Math.PI / 5) * r, Math.sin(j * Math.PI / 5) * r); } };

    // Gesicht – für Tiere und Menschen gleich, nur Größen/Positionen unterschiedlich
    function face(base, t, lx, blinking, P) {
      const { ex, ey, ew, eh, my, cx, cy, line, iris } = P;
      const ln = line;
      const eye = (s) => {
        const x = s * ex + lx;
        g.lineWidth = 2.2; g.strokeStyle = ln; g.fillStyle = '#1f1534';
        if (base === 'sleep' || blinking) { g.beginPath(); g.moveTo(x - ew * 0.8, ey + 1); g.quadraticCurveTo(x, ey + 4, x + ew * 0.8, ey + 1); g.stroke(); return; }
        if (base === 'happy' || base === 'level') { g.beginPath(); g.moveTo(x - ew * 0.8, ey + 2); g.quadraticCurveTo(x, ey - eh * 0.75, x + ew * 0.8, ey + 2); g.stroke(); return; }
        if (base === 'flinch') { g.beginPath(); g.moveTo(x - s * ew * 0.7, ey - 4); g.lineTo(x + s * ew * 0.4, ey); g.lineTo(x - s * ew * 0.7, ey + 4); g.stroke(); return; }
        if (base === 'wow') { g.fillStyle = '#fde047'; g.save(); g.translate(x, ey); g.rotate(t * 3); star(ew * 1.15, ew * 0.5); g.fill(); g.restore(); return; }
        const squint = base === 'angry' ? 0.62 : 1;
        blob(x, ey + eh * (1 - squint) * 0.5, ew, eh * squint); g.fill();
        g.fillStyle = iris; blob(x + lookX * 1.2, ey + eh * 0.3, ew * 0.7, eh * 0.5 * squint); g.fill();
        g.fillStyle = '#fff'; blob(x - ew * 0.35 + lookX, ey - eh * 0.35 * squint, ew * 0.37, eh * 0.33 * squint); g.fill();
        blob(x + ew * 0.37 + lookX, ey + eh * 0.3, ew * 0.18, ew * 0.18); g.fill();
        g.strokeStyle = ln; g.lineWidth = 1.9;
        if (base === 'angry') {
          // Augenbrauen innen runter = grimmig
          g.beginPath(); g.moveTo(x + s * ew * 1.0, ey - eh * 1.35); g.lineTo(x - s * ew * 0.8, ey - eh * 0.75); g.stroke();
        } else if (base === 'sad' || base === 'worried') {
          g.beginPath(); g.moveTo(x + s * ew * 0.9, ey - eh * 1.15); g.lineTo(x - s * ew * 0.6, ey - eh * 1.45); g.stroke();
        }
      };
      eye(-1); eye(1);
      // Bäckchen (beim Ärgern knallrot und aufgeblasen)
      g.fillStyle = base === 'angry' ? 'rgba(239,68,68,.55)' : 'rgba(244,114,182,.45)';
      const bw = base === 'angry' ? 1.25 : 1;
      blob(-cx + lx * 0.5, cy, 6 * bw * P.cs, 3.6 * bw * P.cs); g.fill(); blob(cx + lx * 0.5, cy, 6 * bw * P.cs, 3.6 * bw * P.cs); g.fill();
      // Mund
      const mx = lx * 0.8;
      g.strokeStyle = ln; g.lineWidth = 1.8;
      if (P.beak) {
        g.fillStyle = '#fb923c'; g.beginPath(); g.moveTo(mx - 5, my - 1); g.lineTo(mx + 5, my - 1); g.lineTo(mx, my + (['happy', 'wow', 'level'].includes(base) ? 7 : 5)); g.closePath(); g.fill();
      } else if (base === 'happy' || base === 'wow' || base === 'level') {
        const m = P.ms;
        g.fillStyle = '#9f1239'; g.beginPath(); g.moveTo(mx - 6 * m, my); g.quadraticCurveTo(mx, my + 11 * m, mx + 6 * m, my); g.closePath(); g.fill();
        g.fillStyle = '#fb7185'; blob(mx, my + 5 * m, 3 * m, 2 * m); g.fill();
      } else if (base === 'sad') {
        g.beginPath(); g.moveTo(mx - 5, my + 4); g.quadraticCurveTo(mx, my - 1, mx + 5, my + 4); g.stroke();
      } else if (base === 'angry') {
        // Schmollmund: kleine Zickzack-Linie
        g.beginPath(); g.moveTo(mx - 5, my + 3); g.lineTo(mx - 2.5, my + 1); g.lineTo(mx, my + 3); g.lineTo(mx + 2.5, my + 1); g.lineTo(mx + 5, my + 3); g.stroke();
      } else if (base === 'sleep') {
        g.beginPath(); g.ellipse(mx, my + 2, 2, 2.4, 0, 0, Math.PI * 2); g.stroke();
      } else if (base === 'worried' || base === 'flinch') {
        g.beginPath(); g.moveTo(mx - 5, my + 2); g.lineTo(mx - 2, my); g.lineTo(mx + 1, my + 2); g.lineTo(mx + 4, my); g.stroke();
      } else if (P.cat) {
        g.beginPath(); g.moveTo(mx - 6, my); g.quadraticCurveTo(mx - 3, my + 4, mx, my); g.quadraticCurveTo(mx + 3, my + 4, mx + 6, my); g.stroke();
      } else {
        g.beginPath(); g.moveTo(mx - 3.5, my); g.quadraticCurveTo(mx, my + 3.5, mx + 3.5, my); g.stroke();
      }
    }

    // ---- Tiere
    function drawAnimal(base, t, lx, blinking) {
      g.lineCap = 'round';
      if (kind === 'katze') {
        g.strokeStyle = K.shade; g.lineWidth = 7;
        g.beginPath(); g.moveTo(26, 20); g.quadraticCurveTo(50, 18 + Math.sin(t * 3) * 6, 44, -4 + Math.sin(t * 3 + 1) * 8); g.stroke();
      }
      if (kind === 'fuchs') {
        g.save(); g.translate(28, 18); g.rotate(-0.5 + Math.sin(t * 2.6) * 0.18);
        g.fillStyle = K.shade; blob(14, -6, 20, 10); g.fill();
        g.fillStyle = K.belly; blob(28, -8, 7, 6); g.fill();
        g.restore();
      }
      const earWiggle = Math.sin(t * 1.7) * 0.06 + (base === 'sad' ? 0.35 : 0);
      if (kind === 'katze' || kind === 'fuchs') {
        for (const s of [-1, 1]) {
          g.save(); g.translate(s * 20, -22); g.rotate(s * (0.25 + earWiggle));
          g.fillStyle = K.body; g.beginPath(); g.moveTo(-11, 6); g.lineTo(0, -18); g.lineTo(11, 6); g.closePath(); g.fill();
          g.fillStyle = K.ear; g.beginPath(); g.moveTo(-6, 4); g.lineTo(0, -10); g.lineTo(6, 4); g.closePath(); g.fill();
          g.restore();
        }
      }
      if (kind === 'hase') {
        for (const s of [-1, 1]) {
          const flop = base === 'sad' || base === 'sleep' ? 1.1 : s === 1 ? Math.max(0, Math.sin(t * 0.9)) * 0.5 : 0;
          g.save(); g.translate(s * 12, -24); g.rotate(s * (0.15 + flop) + earWiggle * s);
          g.fillStyle = K.body; blob(0, -18, 8, 20); g.fill();
          g.fillStyle = K.ear; blob(0, -17, 4, 14); g.fill();
          g.restore();
        }
      }
      g.fillStyle = kind === 'pinguin' ? '#fb923c' : K.shade;
      blob(-14, 28, 10, 5); g.fill(); blob(14, 28, 10, 5); g.fill();
      const gr = g.createRadialGradient(-10, -14, 6, 0, 0, 44);
      gr.addColorStop(0, K.body); gr.addColorStop(1, K.shade);
      g.fillStyle = gr;
      blob(0, 0, 36, 31); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1.5; g.stroke();
      if (K.belly) { g.fillStyle = K.belly; blob(0, 10, 24, kind === 'pinguin' ? 21 : 16); g.fill(); }
      if (kind === 'fuchs') { g.fillStyle = K.belly; blob(-15, 6, 12, 9); g.fill(); blob(15, 6, 12, 9); g.fill(); }
      const ln = K.line === '#0b1020' ? '#f8fafc' : K.line;
      face(base, t, lx, blinking, { ex: 13, ey: -4 + (base === 'sad' ? 3 : 0), ew: 7, eh: 8.5, my: 6, cx: 22, cy: 7, cs: 1, ms: 1, line: ln, iris: '#6d5bd0', beak: kind === 'pinguin', cat: kind !== 'pinguin' });
      if (kind === 'katze') {
        g.strokeStyle = 'rgba(124,74,45,.35)'; g.lineWidth = 1;
        for (const s of [-1, 1]) for (const d of [-2, 2]) { g.beginPath(); g.moveTo(s * 26, 4 + d); g.lineTo(s * 36, 2 + d * 2); g.stroke(); }
      }
    }

    // ---- kleine Menschen im Kostüm (großer Kopf, kleiner Körper)
    const HEAD = -24;   // Kopfmitte
    function drawHuman(base, t, lx, blinking, armUp, armAngry) {
      const C = K.human;
      g.lineCap = 'round'; g.lineJoin = 'round';
      // Schwänzchen am Kostüm
      if (C === 'dino') {
        g.fillStyle = K.shade; g.beginPath(); g.moveTo(12, 14); g.quadraticCurveTo(34, 18 + Math.sin(t * 3) * 2, 40, 28); g.quadraticCurveTo(26, 28, 12, 26); g.closePath(); g.fill();
        g.fillStyle = K.inner; for (const [x, y] of [[22, 17], [30, 21]]) { g.beginPath(); g.moveTo(x - 3, y + 1); g.lineTo(x + 1, y - 4); g.lineTo(x + 3, y + 2); g.fill(); }
      }
      if (C === 'katze') { g.strokeStyle = K.shade; g.lineWidth = 5; g.beginPath(); g.moveTo(14, 20); g.quadraticCurveTo(34, 20 + Math.sin(t * 3) * 5, 30, 2 + Math.sin(t * 3 + 1) * 6); g.stroke(); }
      if (C === 'hase') { g.fillStyle = '#fff'; blob(16, 20, 6, 6); g.fill(); }
      if (C === 'baer') { g.fillStyle = K.shade; blob(15, 21, 5, 5); g.fill(); }

      // Füße + Körper (Strampelanzug)
      const stomp = base === 'angry' ? Math.max(0, Math.sin(t * 22)) * 3 : 0;
      g.fillStyle = K.shade;
      blob(-8, 28 - stomp, 8, 4.5); g.fill(); blob(8, 28, 8, 4.5); g.fill();
      const gb = g.createLinearGradient(0, -4, 0, 28);
      gb.addColorStop(0, K.hood); gb.addColorStop(1, K.shade);
      g.fillStyle = gb; rrect(-15, -4, 30, 31, 13); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1.2; g.stroke();
      if (C === 'dino' || C === 'baer' || C === 'hase') { g.fillStyle = C === 'dino' ? '#d9f99d' : C === 'hase' ? '#fce7f3' : K.inner; blob(0, 13, 9, 10); g.fill(); }
      // Reißverschluss
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 22); g.stroke();

      // Arme (Ärmel + Händchen)
      const arm = (s, ang) => {
        g.save(); g.translate(s * 14, 2); g.rotate(ang);
        g.fillStyle = K.hood; rrect(-4.5, -2, 9, 15, 4.5); g.fill();
        g.fillStyle = K.skin; blob(0, 14, 4.2, 4.2); g.fill();
        g.restore();
      };
      let la = 0.35, ra = -0.35;
      if (armUp) { const w = armUp > 1 ? Math.sin(t * 18) * 0.12 : 0; la = Math.PI - 0.5 + w; ra = -Math.PI + 0.5 - w; }
      if (armAngry) { const sh = Math.sin(t * 30) * 0.15; la = 0.15 + sh; ra = -0.15 - sh; }
      if (act && act.type === 'stack' && act.carry && performance.now() < act.carry) { if (act.side > 0) ra = -Math.PI + 0.9; else la = Math.PI - 0.9; }
      arm(-1, la); arm(1, ra);

      // Kopf: Kapuze mit Ohren
      g.save(); g.translate(0, HEAD);
      const wig = Math.sin(t * 1.7) * 0.05 + (base === 'sad' ? 0.3 : 0);
      if (C === 'hase') {
        for (const s of [-1, 1]) {
          const flop = base === 'sad' || base === 'sleep' ? 0.9 : s === 1 ? Math.max(0, Math.sin(t * 0.9)) * 0.45 : 0;
          g.save(); g.translate(s * 11, -22); g.rotate(s * (0.18 + flop) + wig * s);
          g.fillStyle = K.hood; blob(0, -16, 7.5, 18); g.fill();
          g.fillStyle = K.inner; blob(0, -15, 3.8, 13); g.fill();
          g.restore();
        }
      }
      if (C === 'katze') {
        for (const s of [-1, 1]) {
          g.save(); g.translate(s * 18, -20); g.rotate(s * (0.3 + wig));
          g.fillStyle = K.hood; g.beginPath(); g.moveTo(-10, 6); g.lineTo(0, -15); g.lineTo(10, 6); g.closePath(); g.fill();
          g.fillStyle = K.inner; g.beginPath(); g.moveTo(-5, 4); g.lineTo(0, -7); g.lineTo(5, 4); g.closePath(); g.fill();
          g.restore();
        }
      }
      if (C === 'baer') {
        for (const s of [-1, 1]) { g.fillStyle = K.hood; blob(s * 21, -21, 9, 9); g.fill(); g.fillStyle = K.inner; blob(s * 21, -21, 5, 5); g.fill(); }
      }
      if (C === 'dino') {
        g.fillStyle = K.inner;
        for (const a of [-0.55, -0.1, 0.35]) {
          g.save(); g.rotate(a); g.beginPath(); g.moveTo(-6, -26); g.lineTo(0, -38); g.lineTo(6, -26); g.closePath(); g.fill(); g.restore();
        }
      }
      // Kapuze
      const gh = g.createRadialGradient(-8, -10, 4, 0, 0, 32);
      gh.addColorStop(0, K.hood); gh.addColorStop(1, K.shade);
      g.fillStyle = gh; blob(0, 0, 29, 27); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.2; g.stroke();
      // Gesicht + Haare
      g.save();
      blob(0, 4, 21.5, 19); g.clip();
      g.fillStyle = K.skin; g.fillRect(-24, -20, 48, 46);
      g.fillStyle = K.hair;
      g.beginPath(); g.moveTo(-23, -8);
      // Pony mit Zacken
      const pts = [[-23, -2], [-17, -9], [-13, 0], [-7, -8], [-2, -3], [4, -9], [9, -1], [14, -8], [19, 1], [23, -4], [23, -20], [-23, -20]];
      for (const [x, y] of pts) g.lineTo(x, y);
      g.closePath(); g.fill();
      g.restore();
      // Seitensträhnen
      g.fillStyle = K.hair;
      blob(-19, 8, 4, 9); g.fill(); blob(19, 8, 4, 9); g.fill();
      // Kapuzenrand
      g.strokeStyle = K.shade; g.lineWidth = 2.5; blob(0, 4, 21.5, 19); g.stroke();
      if (C === 'dino') {
        // Dino-Zähnchen am Kapuzenrand
        g.fillStyle = '#fff';
        for (let i = -2; i <= 2; i++) { const x = i * 7.5, y = -14 + Math.abs(i) * 1.6; g.beginPath(); g.moveTo(x - 3, y - 1); g.lineTo(x + 3, y - 1); g.lineTo(x, y + 4); g.closePath(); g.fill(); }
      }
      const ey = 7 + (base === 'sad' ? 1.5 : 0);
      face(base, t, lx * 0.8, blinking, { ex: 8.5, ey, ew: 5, eh: 6.3, my: 16, cx: 14, cy: 13, cs: 0.75, ms: 0.7, line: K.line, iris: K.iris });
      // Ärger-Zeichen
      if (base === 'angry') {
        const pul = 1 + Math.sin(t * 14) * 0.12;
        g.save(); g.translate(22, -20); g.scale(pul, pul); g.strokeStyle = '#ef4444'; g.lineWidth = 2.6;
        for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.arc(5.5, 5.5, 4, Math.PI, Math.PI * 1.5); g.stroke(); }
        g.restore();
      }
      g.restore();
    }

    function drawFx() {
      for (let i = fx.length - 1; i >= 0; i--) {
        const p = fx[i];
        p.x += p.vx; p.y += p.vy; p.life -= p.type === 'z' ? 0.008 : 0.014;
        if (p.type === 'tear') p.vy += 0.08;
        if (p.life <= 0) { fx.splice(i, 1); continue; }
        g.save(); g.globalAlpha = Math.min(1, p.life * 1.5); g.translate(p.x, p.y);
        if (p.type === 'heart') {
          g.fillStyle = '#f472b6'; g.scale(0.9, 0.9);
          g.beginPath(); g.moveTo(0, 4); g.bezierCurveTo(-9, -3, -4, -10, 0, -5); g.bezierCurveTo(4, -10, 9, -3, 0, 4); g.fill();
        } else if (p.type === 'star') {
          g.rotate(p.rot += 0.05); g.fillStyle = '#fde047'; star(6, 2.5); g.fill();
        } else if (p.type === 'z') {
          g.fillStyle = '#c7d2fe'; g.font = `bold ${10 + (1 - p.life) * 8}px Segoe UI, sans-serif`; g.fillText('z', 0, 0);
        } else if (p.type === 'tear') {
          g.fillStyle = '#7dd3fc'; g.beginPath(); g.moveTo(0, -4); g.quadraticCurveTo(4, 2, 0, 4); g.quadraticCurveTo(-4, 2, 0, -4); g.fill();
        } else if (p.type === 'confetti') {
          g.rotate(p.rot += 0.15); g.fillStyle = ['#f43f5e', '#facc15', '#22c55e', '#38bdf8', '#a855f7'][p.k % 5]; g.fillRect(-3, -1.5, 6, 3);
        } else if (p.type === 'sweat') {
          g.fillStyle = '#93c5fd'; g.beginPath(); g.moveTo(0, -5); g.quadraticCurveTo(4, 1, 0, 4); g.quadraticCurveTo(-4, 1, 0, -5); g.fill();
        } else if (p.type === 'puff') {
          // Dampfwölkchen vor Wut
          const r = 4 + (1 - p.life) * 7;
          g.fillStyle = 'rgba(226,232,240,.85)'; blob(0, 0, r, r * 0.8); g.fill(); blob(r * 0.7, 1, r * 0.6, r * 0.5); g.fill(); blob(-r * 0.7, 1, r * 0.6, r * 0.5); g.fill();
        }
        g.restore();
      }
    }

    function frame(now) {
      if (!alive) return;
      if (!still) raf = requestAnimationFrame(frame);
      const t = (now - t0) / 1000;
      if (mood !== 'idle' && now > moodUntil) mood = 'idle';
      const base = isOver ? 'sad' : sleeping ? 'sleep' : mood !== 'idle' ? mood : worried ? 'worried' : 'idle';

      // Spielen nur, wenn gerade nichts anderes los ist
      if (base === 'idle' && !act && now > nextAct) startActivity(now);
      if (act && act.type !== 'stack' && !['idle', 'flinch'].includes(base)) { act = null; nextAct = now + 3000; }
      if (act && act.type === 'stack' && (isOver || sleeping)) { act = null; props.length = 0; }
      if (act && now > act.end) { act = null; props.length = 0; nextAct = now + rnd(2500, 5500); }

      if (now > blinkAt) { blinkUntil = now + 130; blinkAt = now + rnd(2200, 5200); }
      const blinking = now < blinkUntil;
      lookX += (lookTarget - lookX) * 0.12;

      // Körper-Bewegung
      let jy = 0, spin = 0, sx = 1, sy = 1;
      if (jump) {
        const p = (now - jump.start) / jump.dur;
        if (p >= 1) jump = null;
        else {
          jy = Math.sin(p * Math.PI) * jump.h;
          if (jump.spin) spin = p * Math.PI * 2;
          if (p < 0.12) { sy = 0.85; sx = 1.12; } else if (p > 0.9) { sy = 0.9; sx = 1.08; } else { sy = 1.08; sx = 0.94; }
        }
      }
      if (['happy', 'level', 'wow'].includes(base) && !jump) doJump(base === 'wow' ? 34 : 22, base === 'wow' ? 700 : 520, base === 'wow');
      if (base === 'angry' && !jump) doJump(4, 160);     // stampft auf
      let sway = 0;
      if (act && act.type === 'hug') sway = Math.sin(t * 3) * 0.12;
      if (base === 'sleep') sway = -0.12;
      if (base === 'sad') { sy *= 0.94; sx *= 1.04; }
      if (base === 'flinch') { sy *= 0.88; sx *= 1.1; }
      if (base === 'angry') sway = Math.sin(t * 25) * 0.04;
      if (!K.human) sy *= 1 + Math.sin(t * 2.4) * 0.012;

      const bx = 85, by = GROUND - 32 - jy + (1 - sy) * 32;
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.clearRect(0, 0, W, H);

      g.fillStyle = 'rgba(0,0,0,.28)';
      blob(85, GROUND + 3, 34 * (1 - jy / 120), 6 * (1 - jy / 120)); g.fill();

      if (act && act.type === 'stack') updateStack(now);
      else if (act && act.type === 'peek') lookTarget = -1;

      g.save();
      g.translate(bx, by + 30); g.rotate(sway); g.rotate(spin); g.scale(sx, sy); g.translate(0, -30);
      const lx = lookX * 3;
      let up = 0;
      if (['happy', 'wow', 'level'].includes(base)) up = 2;
      let juggleY = 0, juggleX = 0, juggleR = 0;
      if (act && act.type === 'juggle') {
        const cyc = ((now - act.start) % 1300) / 1300;
        juggleY = Math.sin(cyc * Math.PI) * 50; juggleX = Math.sin(cyc * Math.PI * 2) * 6; juggleR = cyc * Math.PI * 2;
        if (cyc > 0.95) act.swapped = true; else if (cyc < 0.2 && act.swapped) { act.swapped = false; act.k = (act.k + 1 + Math.floor(rnd(0, 5))) % 7; }
        lookTarget = Math.sin(cyc * Math.PI * 2) * 0.4;
        up = 1;
      }

      if (K.human) drawHuman(base, t, lx, blinking, up, base === 'angry');
      else {
        drawAnimal(base, t, lx, blinking);
        g.fillStyle = K.shade;
        const arm = (s, ang) => { g.save(); g.translate(s * 30, 6); g.rotate(ang); blob(0, 8, 6, 9); g.fill(); g.restore(); };
        const a = up ? Math.PI * 0.8 + (up > 1 ? Math.sin(t * 18) * 0.15 : 0) : 0;
        arm(-1, -a - 0.3); arm(1, a + 0.3);
      }
      if (act && act.type === 'juggle') drawTetro(act.k, juggleX, (K.human ? -62 : -40) - juggleY, 12, juggleR);
      if (act && act.type === 'hug') {
        const hy = K.human ? 14 : 18;
        drawTetro(1, 0, hy, K.human ? 11 : 14, Math.sin(t * 3) * 0.08);
        g.fillStyle = K.human ? K.skin : K.shade;
        const hx = K.human ? 11 : 16, hr = K.human ? 4.2 : 6.5;
        blob(-hx, hy - 3, hr, hr); g.fill(); blob(hx, hy - 3, hr, hr); g.fill();
        if (Math.random() < 0.02) burst('heart', 1, 85, 70);
      }
      g.restore();

      const headY = K.human ? by + HEAD - 6 : by;
      if (base === 'sleep' && Math.random() < 0.02) fx.push({ type: 'z', x: 110, y: headY - 20, vx: 0.35, vy: -0.4, life: 1 });
      if (base === 'sad' && Math.random() < 0.03) fx.push({ type: 'tear', x: 85 - (K.human ? 8.5 : 13) + rnd(-1, 1), y: headY + (K.human ? 16 : 4), vx: rnd(-0.3, 0), vy: 0.4, life: 0.9 });
      if (base === 'worried' && Math.random() < 0.025) fx.push({ type: 'sweat', x: K.human ? 108 : 118, y: headY - 14, vx: 0.15, vy: 0.4, life: 0.8 });
      if (base === 'angry' && Math.random() < 0.04) fx.push({ type: 'puff', x: 85 + rnd(-14, 14), y: headY - 30, vx: rnd(-0.4, 0.4), vy: -0.7, life: 0.9 });
      drawFx();
    }
    if (still) frame(performance.now()); else raf = requestAnimationFrame(frame);

    return {
      setKind(k) { if (KINDS[k]) { kind = k; K = KINDS[k]; } },
      line(n) {
        if (n >= 4) { setMood('wow', 1400); burst('star', 8, 85, 70); burst('confetti', 14, 85, 40); }
        else { setMood('happy', 700 + n * 150); burst('heart', n, 85, 70); }
      },
      level() { setTimeout(() => { setMood('level', 1300); burst('confetti', 22, 85, 30); burst('star', 4, 85, 60); }, 300); },
      drop() { if (mood === 'idle') setMood('flinch', 180); },
      best() { burst('heart', 5, 85, 60); },
      danger(v) { worried = v; },
      pause(v) { sleeping = v; },
      over() { isOver = true; act = null; props.length = 0; },
      look(fr) { if (!act) lookTarget = -1 + fr * 0.7; },   // Spielfeld liegt links
      play(type, falls) { startActivity(performance.now(), type); if (act && falls !== undefined) act.falls = falls; },
      destroy() { alive = false; cancelAnimationFrame(raf); }
    };
  }

  // Standbild für die Auswahl im Einstellungsfenster
  const snapshot = (canvas, kind, block) => Buddy(canvas, { kind, block, still: true });

  window.BlockBuddy = { create: Buddy, snapshot, KINDS };
})();
