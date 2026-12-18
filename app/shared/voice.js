// Sprachchat in einem Raum: jeder, der ihn einschaltet, bekommt eine direkte Audio-Verbindung zu allen anderen mit Sprachchat.
// Wer dabei ist, verteilt der Gastgeber über den Raum. Signalisierung über Orbit (wie bei den Räumen).
// Nutzt die Audio-Einstellungen von Orbit: Mikrofon/Lautsprecher, Sprachaktivierung oder Push-to-Talk, Rauschunterdrückung.
//   const voice = new Voice(room, { id, name }); voice.mount(container)   // kleine Leiste (Spiele, Zusammen schauen)
//   voice.onUpdate = () => ...                                            // für eigene Oberflächen (Sprachchat-Modul)
window.Voice = class Voice {
  constructor(room, me) {
    this.room = room;
    this.me = me;
    this.on = false;
    this.muted = false;      // Mikrofon aus
    this.deaf = false;       // Ton aus (andere nicht hören)
    this.members = [];       // [{ id, name }] mit Sprachchat
    this.peers = new Map();  // id -> { pc, audio }
    this.screen = null;      // eigener geteilter Bildschirm (MediaStream)
    this.spcs = new Map();   // Zuschauer-id -> RTCPeerConnection (ich zeige)
    this.rpcs = new Map();   // Zeigender-id -> { pc, stream } (ich schaue)
    this.stream = null;      // was übertragen wird
    this.probe = null;       // Kopie fürs Messen der eigenen Lautstärke
    this.speaking = new Set();
    this.gate = false;       // wird gerade übertragen?
    this.ptt = false;
    this.pttUntil = 0;
    this.vadUntil = 0;
    this.myLevel = 0;
    this.cfg = { mode: 'vad', threshold: 18, input: '', output: '', noise: true, echo: true, agc: true, outputVolume: 100, sounds: true, pttKey: { vk: 0, label: '' }, pttRelease: 250 };
    this.ready = window.orbit.audio ? window.orbit.audio().then((c) => { this.cfg = { ...this.cfg, ...c }; }).catch(() => {}) : Promise.resolve();
    if (window.orbit.onAudio) window.orbit.onAudio((c) => this.applyCfg(c));
    if (window.orbit.onPtt) window.orbit.onPtt((d) => { this.ptt = d; if (!d) this.pttUntil = Date.now() + (this.cfg.pttRelease || 0); this.updateGate(); });
    room.on('msg', (from, m) => this.onMsg(from, m));
    room.on('signal', (from, p) => this.onSignal(from, p));
    if (room.host) room.on('leave', (id) => { this.members = this.members.filter((x) => x.id !== id); this.share(); });
    if (!room.host) room.on('open', () => { if (this.on) room.send({ t: '_voice', on: true, name: me.name }); });
    setInterval(() => this.levels(), 150);
    setInterval(() => this.updateGate(), 40);
    window.addEventListener('beforeunload', () => { if (this.on && window.orbit.voiceUse) window.orbit.voiceUse(false); });
  }

  /** Lautstärke 0–100 (logarithmisch, wie im Einstellungs-Pegel) */
  static level(an, buf) {
    buf = buf || new Uint8Array(an.fftSize);
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += (v - 128) * (v - 128);
    const rms = Math.sqrt(sum / buf.length) / 128;
    if (rms <= 0.001) return 0;
    const db = 20 * Math.log10(rms); // -60 … 0
    return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  }

  // ---------------------------------------------------------------- Bedienung (kleine Leiste)
  mount(box) {
    this.box = box;
    box.classList.add('voicebox');
    this.render();
  }
  render() {
    if (this.onUpdate) try { this.onUpdate(); } catch {}
    if (!this.box) return;
    const b = (text, title, fn, cls = 'btn ghost small') => { const x = document.createElement('button'); x.className = cls; x.textContent = text; x.title = title; x.onclick = fn; return x; };
    const parts = [];
    if (!this.on) parts.push(b('🎙 Sprachchat', 'Mit den anderen sprechen', () => this.enable()));
    else {
      const ptt = this.cfg.mode === 'ptt';
      const label = this.muted ? '🔇 Stumm' : ptt ? `🎙 ${this.cfg.pttKey.label || 'Taste?'}` : '🎙 An';
      parts.push(b(label, this.muted ? 'Mikrofon einschalten' : ptt ? `Push-to-Talk: ${this.cfg.pttKey.label || 'keine Taste festgelegt (Einstellungen → Sprache & Audio)'} – klicken zum Stummschalten` : 'Mikrofon stumm schalten', () => this.toggleMute(), `btn small ${this.muted ? 'ghost' : ''}${this.gate && !this.muted ? ' talking' : ''}`));
      parts.push(b(this.deaf ? '🔈 Ton aus' : '🎧', this.deaf ? 'Ton wieder an' : 'Ton aus (niemanden hören)', () => this.toggleDeaf()));
      parts.push(b('✕', 'Sprachchat verlassen', () => this.disable()));
    }
    const who = document.createElement('span');
    who.className = 'voicewho small';
    for (const m of this.members) {
      const s = document.createElement('span');
      s.className = `vm${this.speaking.has(m.id) ? ' talk' : ''}`;
      s.textContent = m.id === this.me.id ? 'Du' : m.name;
      who.append(s);
    }
    this.box.replaceChildren(...parts, who);
    if (this.error && !this.on) { const e = document.createElement('span'); e.className = 'small'; e.style.color = '#fb7185'; e.textContent = this.error; this.box.append(e); }
  }

  // ---------------------------------------------------------------- Mikrofon
  constraints() {
    const c = this.cfg;
    return { audio: { deviceId: c.input ? { exact: c.input } : undefined, echoCancellation: c.echo, noiseSuppression: c.noise, autoGainControl: c.agc }, video: false };
  }
  async openMic() {
    try { return await navigator.mediaDevices.getUserMedia(this.constraints()); }
    catch (e) {
      // gewähltes Mikrofon nicht da (ausgesteckt?) -> Windows-Standard
      if (this.cfg.input) return navigator.mediaDevices.getUserMedia({ audio: { ...this.constraints().audio, deviceId: undefined }, video: false });
      throw e;
    }
  }
  setProbe(stream) {
    if (this.probe) for (const t of this.probe.getTracks()) t.stop();
    this.probe = stream.clone(); // eigene Kopie, damit das Messen auch bei "Mikro zu" weiterläuft
    try {
      this.ac = this.ac || new AudioContext();
      const an = this.ac.createAnalyser();
      an.fftSize = 512;
      this.ac.createMediaStreamSource(this.probe).connect(an);
      this.myAnalyser = an;
    } catch {}
  }
  async enable() {
    await this.ready;
    try {
      this.stream = await this.openMic();
    } catch (e) {
      this.error = 'Kein Mikrofon gefunden oder Zugriff gesperrt (Windows-Einstellungen → Datenschutz → Mikrofon).';
      this.render();
      return false;
    }
    this.error = '';
    this.on = true;
    this.muted = false;
    this.setProbe(this.stream);
    this.updateGate(true);
    if (window.orbit.voiceUse) window.orbit.voiceUse(true);
    if (this.room.host) { this.add(this.me.id, this.me.name); this.share(); }
    else this.room.send({ t: '_voice', on: true, name: this.me.name });
    this.beep('join');
    this.render();
    return true;
  }
  disable() {
    if (!this.on) return;
    this.stopScreen(true);
    for (const id of [...this.rpcs.keys()]) this.closeView(id);
    this.on = false;
    for (const id of [...this.peers.keys()]) this.hangup(id);
    for (const s of [this.stream, this.probe]) if (s) for (const t of s.getTracks()) t.stop();
    this.stream = null;
    this.probe = null;
    this.myAnalyser = null;
    if (window.orbit.voiceUse) window.orbit.voiceUse(false);
    if (this.room.host) { this.members = this.members.filter((x) => x.id !== this.me.id); this.share(); }
    else this.room.send({ t: '_voice', on: false });
    this.beep('leave');
    this.render();
  }
  toggleMute() {
    this.muted = !this.muted;
    if (!this.muted && this.deaf) this.toggleDeaf(true);
    this.beep(this.muted ? 'mute' : 'unmute');
    this.updateGate(true);
    this.render();
  }
  toggleDeaf(silent) {
    this.deaf = !this.deaf;
    for (const p of this.peers.values()) p.audio.muted = this.deaf;
    if (this.deaf && !this.muted) { this.muted = true; this.updateGate(true); }
    if (!silent) this.beep(this.deaf ? 'mute' : 'unmute');
    this.render();
  }

  /** Wird gerade übertragen? (Stumm / Push-to-Talk / Sprachaktivierung / immer) */
  updateGate(force) {
    if (!this.on || !this.stream) return;
    const now = Date.now();
    if (this.myAnalyser) this.myLevel = Voice.level(this.myAnalyser, this.lvBuf || (this.lvBuf = new Uint8Array(512)));
    let open;
    if (this.muted) open = false;
    else if (this.cfg.mode === 'ptt') open = this.ptt || now < this.pttUntil;
    else if (this.cfg.mode === 'open') open = true;
    else {
      if (this.myLevel >= this.cfg.threshold) this.vadUntil = now + 400; // kurz nachlaufen, damit Wortenden nicht abgeschnitten werden
      open = now < this.vadUntil;
    }
    if (open !== this.gate || force) {
      this.gate = open;
      for (const t of this.stream.getAudioTracks()) t.enabled = open;
      if (this.cfg.mode === 'ptt' && !this.muted && !force) this.beep(open ? 'ptt-on' : 'ptt-off');
      this.render();
    }
  }

  async applyCfg(c) {
    const old = this.cfg;
    this.cfg = { ...this.cfg, ...c };
    for (const p of this.peers.values()) this.applyOutput(p.audio);
    const micChanged = old.input !== this.cfg.input || old.noise !== this.cfg.noise || old.echo !== this.cfg.echo || old.agc !== this.cfg.agc;
    if (this.on && micChanged) {
      // Mikrofon im laufenden Gespräch tauschen
      try {
        const fresh = await this.openMic();
        const track = fresh.getAudioTracks()[0];
        for (const p of this.peers.values()) {
          const sender = p.pc.getSenders().find((s) => s.track && s.track.kind === 'audio');
          if (sender) await sender.replaceTrack(track);
        }
        for (const t of this.stream.getTracks()) t.stop();
        this.stream = fresh;
        this.setProbe(fresh);
      } catch {}
    }
    this.updateGate(true);
  }
  applyOutput(audio) {
    audio.volume = Math.max(0, Math.min(1, (this.cfg.outputVolume ?? 100) / 100));
    audio.muted = this.deaf;
    if (audio.setSinkId) audio.setSinkId(this.cfg.output || '').catch(() => {});
  }

  /** kleine Töne (Beitreten, Verlassen, Stumm, Push-to-Talk) */
  beep(kind) {
    if (!this.cfg.sounds) return;
    try {
      this.ac = this.ac || new AudioContext();
      const ac = this.ac;
      if (ac.setSinkId && this.cfg.output !== this.sinkSet) { this.sinkSet = this.cfg.output; ac.setSinkId(this.cfg.output || '').catch(() => {}); }
      const tones = { join: [523, 784], leave: [784, 523], mute: [440, 330], unmute: [330, 440], 'ptt-on': [880], 'ptt-off': [660], other: [659, 880], otherleave: [880, 659] }[kind] || [600];
      const vol = kind.startsWith('ptt') ? 0.04 : 0.08;
      tones.forEach((f, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        const t0 = ac.currentTime + i * 0.09;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
        o.connect(g).connect(ac.destination);
        o.start(t0);
        o.stop(t0 + 0.14);
      });
    } catch {}
  }

  // ---------------------------------------------------------------- Wer ist dabei (Gastgeber verteilt)
  add(id, name) { if (!this.members.some((x) => x.id === id)) this.members.push({ id, name }); }
  share() {
    if (!this.room.host) return;
    this.room.broadcast({ t: '_voices', list: this.members });
    this.sync();
  }
  onMsg(from, m) {
    if (m.t === '_voice' && this.room.host) {
      if (m.on) this.add(from, m.name || from);
      else this.members = this.members.filter((x) => x.id !== from);
      this.share();
    }
    if (m.t === '_live' && this.room.host) {
      const x = this.members.find((y) => y.id === from);
      if (x) { x.live = Boolean(m.on); this.share(); }
    }
    if (m.t === '_voices' && !this.room.host) { this.members = m.list || []; this.sync(); }
  }
  sync() {
    const before = new Set(this.knownIds || []);
    const ids = new Set(this.members.map((x) => x.id));
    if (this.on) {
      for (const id of ids) if (id !== this.me.id && !before.has(id) && before.size) this.beep('other');
      for (const id of before) if (!ids.has(id) && id !== this.me.id) this.beep('otherleave');
    }
    this.knownIds = [...ids];
    for (const id of [...this.peers.keys()]) if (!ids.has(id) || !this.on) this.hangup(id);
    for (const [id, r] of [...this.rpcs]) if (!ids.has(id) || (!(this.members.find((m) => m.id === id) || {}).live && Date.now() - r.t > 5000)) this.closeView(id);
    this.syncScreen();
    if (this.on && ids.has(this.me.id)) {
      for (const m of this.members) {
        if (m.id === this.me.id || this.peers.has(m.id)) continue;
        if (this.me.id < m.id) this.call(m.id); // der mit der kleineren ID ruft an
      }
    }
    this.render();
  }

  // ---------------------------------------------------------------- Verbindungen
  async peer(id) {
    const pc = await window.rtc.createPeer();
    const audio = new Audio();
    audio.autoplay = true;
    this.applyOutput(audio);
    const p = { pc, audio };
    this.peers.set(id, p);
    for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream);
    pc.ontrack = (e) => { audio.srcObject = e.streams[0] || new MediaStream([e.track]); audio.play().catch(() => {}); this.watchLevel(id, audio.srcObject); };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState) && this.peers.get(id) === p) { this.hangup(id); setTimeout(() => this.sync(), 2000); }
      this.render();
    };
    return p;
  }
  async call(id) {
    const { pc } = await this.peer(id);
    await pc.setLocalDescription(await pc.createOffer());
    await window.rtc.waitForIce(pc);
    window.orbit.send(id, 'rtc', { roomId: this.room.id, kind: 'v-offer', sdp: pc.localDescription.sdp });
  }
  async onSignal(from, p) {
    if (p.kind === 's-offer') return this.onScreenOffer(from, p);
    if (p.kind === 's-answer') {
      const pc = this.spcs.get(from);
      if (pc && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: p.sdp }).catch(() => {});
      return;
    }
    if (p.kind === 's-stop') { this.closeView(from); this.render(); return; }
    if (p.kind === 'v-offer') {
      if (!this.on) return;
      if (this.peers.has(from)) this.hangup(from);
      const { pc } = await this.peer(from);
      await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await window.rtc.waitForIce(pc);
      window.orbit.send(from, 'rtc', { roomId: this.room.id, kind: 'v-answer', sdp: pc.localDescription.sdp });
    } else if (p.kind === 'v-answer') {
      const peer = this.peers.get(from);
      if (peer && peer.pc.signalingState === 'have-local-offer') await peer.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp }).catch(() => {});
    }
  }
  hangup(id) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    try { p.pc.close(); } catch {}
    p.audio.srcObject = null;
  }
  /** Verbindungszustand zu einem Teilnehmer: 'ok' | 'connecting' | null */
  state(id) {
    if (id === this.me.id) return this.on ? 'ok' : null;
    const p = this.peers.get(id);
    if (!p) return 'connecting';
    return p.pc.connectionState === 'connected' ? 'ok' : 'connecting';
  }

  // ---------------------------------------------------------------- Bildschirm zeigen (an alle im Sprachchat)
  /** Bildschirm/Fenster zeigen – stream von getUserMedia (Desktop-Aufnahme) */
  startScreen(stream) {
    this.stopScreen(true);
    this.screen = stream;
    const track = stream.getVideoTracks()[0];
    if (track) track.addEventListener('ended', () => this.stopScreen());
    this.setLive(true);
    this.syncScreen();
    this.render();
  }
  stopScreen(silent) {
    if (!this.screen) return;
    for (const t of this.screen.getTracks()) t.stop();
    this.screen = null;
    for (const [id, pc] of this.spcs) {
      try { pc.close(); } catch {}
      window.orbit.send(id, 'rtc', { roomId: this.room.id, kind: 's-stop' }).catch(() => {});
    }
    this.spcs.clear();
    if (this.on) this.setLive(false);
    if (!silent) this.render();
  }
  setLive(on) {
    if (this.room.host) {
      const m = this.members.find((x) => x.id === this.me.id);
      if (m) { m.live = on; this.share(); }
    } else this.room.send({ t: '_live', on });
  }
  /** Jedem im Gespräch eine eigene Verbindung fürs Bild aufbauen (und Weggegangene trennen) */
  syncScreen() {
    if (!this.screen || !this.on) return;
    const ids = new Set(this.members.map((m) => m.id).filter((id) => id !== this.me.id));
    for (const [id, pc] of this.spcs) if (!ids.has(id)) { try { pc.close(); } catch {} this.spcs.delete(id); }
    for (const id of ids) if (!this.spcs.has(id)) this.offerScreen(id).catch(() => this.spcs.delete(id));
  }
  async offerScreen(id) {
    const pc = await window.rtc.createPeer();
    this.spcs.set(id, pc);
    const track = this.screen.getVideoTracks()[0];
    const sender = pc.addTrack(track, this.screen);
    for (const t of this.screen.getAudioTracks()) pc.addTrack(t, this.screen);
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState) && this.spcs.get(id) === pc) {
        this.spcs.delete(id);
        setTimeout(() => this.syncScreen(), 2000);
      }
    };
    await pc.setLocalDescription(await pc.createOffer());
    await window.rtc.waitForIce(pc);
    if (this.spcs.get(id) !== pc) return;
    await window.orbit.send(id, 'rtc', { roomId: this.room.id, kind: 's-offer', sdp: pc.localDescription.sdp });
    try {
      // Viele Zuschauer = mehr Upload -> pro Zuschauer etwas weniger Bitrate
      const n = Math.max(1, this.spcs.size);
      const prm = sender.getParameters();
      prm.encodings = prm.encodings && prm.encodings.length ? prm.encodings : [{}];
      prm.encodings[0].maxBitrate = Math.round(Math.max(1.5e6, 6e6 / n));
      prm.degradationPreference = 'balanced';
      await sender.setParameters(prm);
    } catch {}
  }
  async onScreenOffer(from, p) {
    if (!this.on) return;
    this.closeView(from);
    const pc = await window.rtc.createPeer();
    const rec = { pc, stream: null, t: Date.now() };
    this.rpcs.set(from, rec);
    pc.ontrack = (e) => {
      rec.stream = e.streams[0] || new MediaStream([e.track]);
      this.render();
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed'].includes(pc.connectionState) && this.rpcs.get(from) === rec) { this.rpcs.delete(from); this.render(); }
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await window.rtc.waitForIce(pc);
    window.orbit.send(from, 'rtc', { roomId: this.room.id, kind: 's-answer', sdp: pc.localDescription.sdp });
  }
  closeView(id) {
    const r = this.rpcs.get(id);
    if (!r) return;
    this.rpcs.delete(id);
    try { r.pc.close(); } catch {}
  }
  /** Bild eines Teilnehmers (oder das eigene) */
  screenOf(id) { return id === this.me.id ? this.screen : (this.rpcs.get(id) || {}).stream || null; }

  // ---------------------------------------------------------------- Wer spricht gerade
  watchLevel(id, stream) {
    try {
      this.ac = this.ac || new AudioContext();
      const src = this.ac.createMediaStreamSource(stream);
      const an = this.ac.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      (this.meters = this.meters || new Map()).set(id, an);
    } catch {}
  }
  levels() {
    if (!this.on) return;
    const buf = new Uint8Array(512);
    const now = new Set();
    if (this.gate && !this.muted && this.myLevel > 8) now.add(this.me.id);
    for (const [id, an] of this.meters || []) {
      if (!this.peers.has(id)) continue;
      if (Voice.level(an, buf) > 22) now.add(id);
    }
    const changed = now.size !== this.speaking.size || [...now].some((x) => !this.speaking.has(x));
    this.speaking = now;
    if (changed) this.render();
  }
};
