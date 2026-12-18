// Soundeffekte + Musik für die Spiele – alles live per WebAudio erzeugt (keine Audiodateien).
window.SFX = (() => {
  let ac = null;
  let master = null;
  let musicBus = null;
  let muted = false;
  let musicOn = true;
  try {
    muted = localStorage.getItem('orbit-sfx-muted') === '1';
    musicOn = localStorage.getItem('orbit-music-off') !== '1';
  } catch {}

  function ctx() {
    if (!ac) {
      ac = new AudioContext();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.32;
      master.connect(ac.destination);
      musicBus = ac.createGain();
      musicBus.gain.value = 0.55;
      musicBus.connect(master);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const hz = (n) => {
    if (typeof n === 'number') return n;
    const m = /^([A-G]#?)(\d)$/.exec(n);
    return 440 * Math.pow(2, (NOTE[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
  };

  function tone(freq, dur, o = {}) {
    const c = ctx();
    const t = c.currentTime + (o.delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(hz(freq), t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(hz(o.to), t + dur);
    const vol = o.vol == null ? 0.25 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(o.bus || master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, o = {}) {
    const c = ctx();
    const t = c.currentTime + (o.delay || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 2000, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(o.vol == null ? 0.3 : o.vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
  }

  const arp = (notes, step, o = {}) => notes.forEach((n, i) => tone(n, o.len || step * 1.6, { ...o, delay: (o.delay || 0) + i * step }));

  const S = {
    click: () => tone(1200, 0.04, { type: 'triangle', vol: 0.15 }),
    move: () => tone(220, 0.03, { type: 'square', vol: 0.06 }),
    rotate: () => tone(520, 0.05, { type: 'square', vol: 0.08, to: 700 }),
    land: () => { tone(110, 0.08, { type: 'triangle', vol: 0.3 }); noise(0.05, { freq: 900, vol: 0.12 }); },
    deal: () => noise(0.07, { filter: 'bandpass', freq: 3500, to: 1500, vol: 0.35 }),
    chip: () => { tone(2600, 0.05, { type: 'triangle', vol: 0.12 }); tone(3300, 0.06, { type: 'triangle', vol: 0.08, delay: 0.04 }); },
    dice: () => { for (let i = 0; i < 6; i++) noise(0.03, { filter: 'bandpass', freq: 1800 + Math.random() * 1500, vol: 0.25, delay: i * 0.055 + Math.random() * 0.02 }); },
    drop: () => { tone(500, 0.16, { type: 'sine', to: 140, vol: 0.3 }); noise(0.05, { freq: 1200, vol: 0.12, delay: 0.14 }); },
    splash: () => noise(0.45, { filter: 'bandpass', freq: 1400, to: 300, vol: 0.28 }),
    boom: () => { noise(0.6, { freq: 1200, to: 60, vol: 0.5 }); tone(90, 0.4, { type: 'sine', to: 35, vol: 0.4 }); },
    sunk: () => { S.boom(); arp(['G4', 'D4', 'G3'], 0.12, { type: 'square', vol: 0.12, delay: 0.25 }); },
    flip: () => noise(0.05, { filter: 'highpass', freq: 2500, vol: 0.18 }),
    match: () => arp(['C5', 'E5', 'G5'], 0.07, { type: 'triangle', vol: 0.18 }),
    turn: () => { tone('E5', 0.12, { type: 'sine', vol: 0.22 }); tone('A5', 0.22, { type: 'sine', vol: 0.22, delay: 0.1 }); },
    join: () => arp(['G4', 'C5'], 0.08, { type: 'sine', vol: 0.18 }),
    score: () => arp(['A4', 'E5'], 0.06, { type: 'square', vol: 0.08 }),
    correct: () => arp(['C5', 'E5', 'G5', 'C6'], 0.06, { type: 'square', vol: 0.1 }),
    wrong: () => { tone(220, 0.18, { type: 'sawtooth', vol: 0.12 }); tone(180, 0.25, { type: 'sawtooth', vol: 0.12, delay: 0.12 }); },
    beep: () => tone(880, 0.08, { type: 'square', vol: 0.12 }),
    go: () => tone(1320, 0.18, { type: 'square', vol: 0.18 }),
    buzz: () => tone(90, 0.35, { type: 'sawtooth', vol: 0.2 }),
    type: () => tone(900, 0.02, { type: 'square', vol: 0.05 }),
    eat: () => tone(660, 0.07, { type: 'square', vol: 0.12, to: 990 }),
    merge: () => tone(330, 0.08, { type: 'triangle', vol: 0.18, to: 520 }),
    line: () => arp(['C5', 'E5', 'G5', 'C6', 'E6'], 0.04, { type: 'square', vol: 0.1 }),
    tetris: () => { arp(['C5', 'E5', 'G5', 'C6', 'G5', 'C6', 'E6', 'G6'], 0.05, { type: 'square', vol: 0.12 }); noise(0.4, { filter: 'highpass', freq: 3000, vol: 0.08, delay: 0.1 }); },
    win: () => arp(['C5', 'E5', 'G5', 'C6', 'G5', 'C6'], 0.11, { type: 'square', vol: 0.12, len: 0.2 }),
    lose: () => arp(['G4', 'F#4', 'F4', 'E4'], 0.18, { type: 'triangle', vol: 0.2, len: 0.3 }),
    over: () => arp(['E4', 'C4', 'A3', 'E3'], 0.14, { type: 'square', vol: 0.12, len: 0.25 })
  };

  function play(name) {
    if (muted || !S[name]) return;
    try { S[name](); } catch {}
  }

  // ---------------------------------------------------------------- Musik (Loop mit Vorplanung)
  let music = null;
  function startMusic(track) {
    stopMusic();
    if (!track || muted || !musicOn) return;
    const c = ctx();
    const beat = 60 / track.bpm;
    const voices = track.voices.map((v) => {
      const total = v.notes.reduce((a, [, l]) => a + l, 0);
      return { ...v, total };
    });
    const loopLen = Math.max(...voices.map((v) => v.total));
    const m = { track, start: c.currentTime + 0.1, cursor: voices.map(() => ({ i: 0, at: 0, loop: 0 })), speed: 1, timer: null };
    const schedule = () => {
      const ahead = c.currentTime + 0.25;
      voices.forEach((v, k) => {
        const cur = m.cursor[k];
        for (;;) {
          const [n, len] = v.notes[cur.i];
          const t = m.start + (cur.loop * loopLen + cur.at) * beat / m.speed;
          if (t > ahead) break;
          if (n && t >= c.currentTime - 0.05) {
            const o = c.createOscillator();
            const g = c.createGain();
            o.type = v.type;
            o.frequency.value = hz(n);
            const d = (len * beat / m.speed) * (v.legato || 0.85);
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(v.vol, t + 0.01);
            g.gain.setValueAtTime(v.vol, t + d * 0.7);
            g.gain.exponentialRampToValueAtTime(0.0001, t + d);
            o.connect(g);
            g.connect(musicBus);
            o.start(t);
            o.stop(t + d + 0.02);
          }
          cur.at += len;
          cur.i++;
          if (cur.i >= v.notes.length) { cur.i = 0; cur.at = 0; cur.loop++; }
        }
      });
    };
    schedule();
    m.timer = setInterval(schedule, 60);
    music = m;
  }
  function stopMusic() {
    if (music) clearInterval(music.timer);
    music = null;
  }
  function musicSpeed(s) {
    if (!music || !ac) return;
    // Tempo ändern ohne Sprung: Startpunkt so verschieben, dass die aktuelle Position gleich bleibt
    const now = ac.currentTime;
    const beatsDone = (now - music.start) * music.speed;
    music.speed = s;
    music.start = now - beatsDone / s;
  }

  function setMuted(v) {
    muted = v;
    try { localStorage.setItem('orbit-sfx-muted', v ? '1' : '0'); } catch {}
    if (master) master.gain.value = v ? 0 : 0.32;
    if (v) stopMusic();
  }
  function setMusicOn(v) {
    musicOn = v;
    try { localStorage.setItem('orbit-music-off', v ? '0' : '1'); } catch {}
    if (!v) stopMusic();
  }

  return { play, startMusic, stopMusic, musicSpeed, setMuted, setMusicOn, get muted() { return muted; }, get musicOn() { return musicOn; } };
})();

// ------------------------------------------------------------------ Musikstücke (gemeinfrei)
// Korobeiniki – russisches Volkslied (19. Jh.), eigene Bearbeitung
window.TRACKS = (() => {
  const q = 1, e = 0.5, dq = 1.5, h = 2;
  const melA = [
    ['E5', q], ['B4', e], ['C5', e], ['D5', q], ['C5', e], ['B4', e],
    ['A4', q], ['A4', e], ['C5', e], ['E5', q], ['D5', e], ['C5', e],
    ['B4', dq], ['C5', e], ['D5', q], ['E5', q],
    ['C5', q], ['A4', q], ['A4', q], [null, q],
    [null, e], ['D5', q], ['F5', e], ['A5', q], ['G5', e], ['F5', e],
    ['E5', dq], ['C5', e], ['E5', q], ['D5', e], ['C5', e],
    ['B4', q], ['B4', e], ['C5', e], ['D5', q], ['E5', q],
    ['C5', q], ['A4', q], ['A4', q], [null, q]
  ];
  const bar = (r, hi) => [[r, e], [hi, e], [r, e], [hi, e], [r, e], [hi, e], [r, e], [hi, e]];
  const bassA = [...bar('E2', 'E3'), ...bar('A2', 'A3'), ...bar('G#2', 'G#3'), ...bar('A2', 'A3'),
    ...bar('D2', 'D3'), ...bar('C2', 'C3'), ...bar('E2', 'E3'), ...bar('A2', 'A3')];
  // Menuett in G (Christian Petzold, um 1725), eigene Bearbeitung
  const melB = [
    ['D5', q], ['G4', e], ['A4', e], ['B4', e], ['C5', e],
    ['D5', q], ['G4', q], ['G4', q],
    ['E5', q], ['C5', e], ['D5', e], ['E5', e], ['F#5', e],
    ['G5', q], ['G4', q], ['G4', q],
    ['C5', q], ['D5', e], ['C5', e], ['B4', e], ['A4', e],
    ['B4', q], ['C5', e], ['B4', e], ['A4', e], ['G4', e],
    ['F#4', q], ['G4', e], ['A4', e], ['B4', e], ['G4', e],
    ['A4', h + q],
    ['D5', q], ['G4', e], ['A4', e], ['B4', e], ['C5', e],
    ['D5', q], ['G4', q], ['G4', q],
    ['E5', q], ['C5', e], ['D5', e], ['E5', e], ['F#5', e],
    ['G5', q], ['G4', q], ['G4', q],
    ['C5', q], ['D5', e], ['C5', e], ['B4', e], ['A4', e],
    ['B4', q], ['C5', e], ['B4', e], ['A4', e], ['G4', e],
    ['A4', q], ['B4', e], ['A4', e], ['G4', e], ['F#4', e],
    ['G4', h + q]
  ];
  const b3 = (n) => [[n, h + q]];
  const bassB = [...b3('G3'), ...b3('B3'), ...b3('C4'), ...b3('B3'), ...b3('A3'), ...b3('G3'), ...b3('D3'), ...b3('D3'),
    ...b3('G3'), ...b3('B3'), ...b3('C4'), ...b3('B3'), ...b3('A3'), ...b3('G3'), ...b3('D3'), ...b3('G2')];
  return {
    a: { name: 'Musik A – Korobeiniki', bpm: 150, voices: [{ notes: melA, type: 'square', vol: 0.09 }, { notes: bassA, type: 'triangle', vol: 0.16, legato: 0.7 }] },
    b: { name: 'Musik B – Menuett', bpm: 130, voices: [{ notes: melB, type: 'square', vol: 0.08 }, { notes: bassB, type: 'triangle', vol: 0.13, legato: 0.95 }] }
  };
})();
