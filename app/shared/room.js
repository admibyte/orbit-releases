// Räume im Modul-Fenster (braucht ../../shared/rtc.js).
//   const room = await Room.host('games', { media: false })   // Gastgeber
//   room.invite([friendIds], { title: 'Poker' })
//   const room = await Room.join('games', roomId, hostId, name, { media: true }) // Gast
// Ereignisse: 'join'|'leave'|'msg'|'decline' (Gastgeber), 'open'|'lost'|'close'|'track' (Gast), 'signal' (beide)
// Gäste verbinden sich nach einem Abbruch automatisch neu (bis zu 2 Minuten).
(() => {
  class Emitter {
    constructor() { this.h = {}; }
    on(t, fn) { (this.h[t] = this.h[t] || []).push(fn); return this; }
    emit(t, ...a) { for (const fn of this.h[t] || []) { try { fn(...a); } catch (e) { console.error(e); } } }
  }

  const listeners = new Map(); // roomId -> fn(type, from, payload)
  const hooked = new Set();
  function hook(mod) {
    if (hooked.has(mod)) return;
    hooked.add(mod);
    window.orbit.on(`${mod}:room`, (type, from, p) => {
      const fn = listeners.get(p && p.roomId);
      if (fn) fn(type, from, p);
    });
  }

  function wire(dc, room, peerId) {
    dc.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      room.emit('msg', peerId, msg);
    };
  }

  class HostRoom extends Emitter {
    constructor(mod, opts) {
      super();
      this.mod = mod;
      this.opts = opts;
      this.id = crypto.randomUUID();
      this.host = true;
      this.peers = new Map(); // peerId -> { pc, dc, name, senders }
    }
    async start() {
      hook(this.mod);
      listeners.set(this.id, (type, from, p) => this.onSignal(type, from, p));
      await window.orbit.invoke(`${this.mod}:room-register`, this.id);
      return this;
    }
    invite(friendIds, info) {
      return window.orbit.invoke(`${this.mod}:room-invite`, this.id, friendIds, info);
    }
    async onSignal(type, from, p) {
      if (type === 'decline') return this.emit('decline', from);
      if (type !== 'rtc') return;
      if (p.kind !== 'offer') return this.emit('signal', from, p);
      const old = this.peers.get(from);
      if (old) { this.peers.delete(from); try { old.pc.close(); } catch {} }
      const pc = await window.rtc.createPeer();
      const peer = { pc, dc: null, name: p.name || from, senders: [] };
      this.peers.set(from, peer);
      const gone = () => { if (this.peers.get(from) === peer) this.drop(from); };
      pc.ondatachannel = (e) => {
        peer.dc = e.channel;
        wire(peer.dc, this, from);
        const joined = () => { if (!peer.joined) { peer.joined = true; this.emit('join', from, peer.name, Boolean(old)); } };
        peer.dc.onopen = joined;
        peer.dc.onclose = gone;
        if (peer.dc.readyState === 'open') joined();
      };
      pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) gone(); };
      await pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
      for (const t of pc.getTransceivers()) {
        if (t.receiver && t.receiver.track && this.opts.media) { t.direction = 'sendonly'; peer.senders.push({ s: t.sender, kind: t.receiver.track.kind }); }
      }
      if (this.stream) this.attach(peer);
      await pc.setLocalDescription(await pc.createAnswer());
      await window.rtc.waitForIce(pc);
      await window.orbit.send(from, 'rtc', { roomId: this.id, kind: 'answer', sdp: pc.localDescription.sdp });
    }
    drop(peerId) {
      const peer = this.peers.get(peerId);
      if (!peer) return;
      this.peers.delete(peerId);
      try { peer.pc.close(); } catch {}
      this.emit('leave', peerId, peer.name);
    }
    send(peerId, msg) {
      const peer = this.peers.get(peerId);
      if (peer && peer.dc && peer.dc.readyState === 'open') peer.dc.send(JSON.stringify(msg));
    }
    broadcast(msg, except) {
      for (const id of this.peers.keys()) if (id !== except) this.send(id, msg);
    }
    /** Video/Ton an alle Gäste schicken (nur mit { media: true }) */
    setStream(stream) {
      this.stream = stream;
      for (const peer of this.peers.values()) this.attach(peer);
    }
    attach(peer) {
      const tracks = this.stream ? this.stream.getTracks() : [];
      for (const { s, kind } of peer.senders) {
        const t = tracks.find((x) => x.kind === kind);
        s.replaceTrack(t || null).catch(() => {});
        if (t && kind === 'video') {
          const prm = s.getParameters();
          if (prm.encodings && prm.encodings.length) {
            prm.encodings[0].maxBitrate = 8000000;
            s.setParameters(prm).catch(() => {});
          }
        }
      }
    }
    close() {
      for (const id of [...this.peers.keys()]) this.drop(id);
      listeners.delete(this.id);
    }
  }

  class GuestRoom extends Emitter {
    constructor(mod, roomId, hostId, name, opts) {
      super();
      Object.assign(this, { mod, id: roomId, hostId, name, opts, host: false, closed: false, attempts: 0 });
    }
    async start() {
      hook(this.mod);
      listeners.set(this.id, (type, from, p) => this.onSignal(type, from, p));
      await window.orbit.invoke(`${this.mod}:room-register`, this.id);
      if (this.opts.media) this.stream = new MediaStream();
      await this.connect();
      return this;
    }
    async connect() {
      const pc = (this.pc = await window.rtc.createPeer());
      if (this.opts.media) {
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
        pc.ontrack = (e) => {
          for (const t of this.stream.getTracks()) if (t.kind === e.track.kind) this.stream.removeTrack(t);
          this.stream.addTrack(e.track);
          this.emit('track', this.stream);
        };
      }
      const dc = (this.dc = pc.createDataChannel('room', { ordered: true }));
      wire(dc, this, this.hostId);
      let wasOpen = false;
      dc.onopen = () => { wasOpen = true; this.attempts = 0; clearTimeout(this.giveUp); this.emit('open'); };
      const lost = () => {
        if (this.pc !== pc || this.closed || this.lostPc === pc) return;
        this.lostPc = pc;
        try { pc.close(); } catch {}
        this.retry(wasOpen);
      };
      dc.onclose = lost;
      pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) setTimeout(() => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) lost(); }, pc.connectionState === 'disconnected' ? 3000 : 0); };
      await pc.setLocalDescription(await pc.createOffer());
      await window.rtc.waitForIce(pc);
      await window.orbit.send(this.hostId, 'rtc', { roomId: this.id, kind: 'offer', sdp: pc.localDescription.sdp, name: this.name });
      // Keine Antwort? Nochmal versuchen
      clearTimeout(this.answerTimer);
      this.answerTimer = setTimeout(() => { if (this.pc === pc && dc.readyState !== 'open') lost(); }, 12000);
    }
    retry(wasOpen) {
      if (this.closed) return;
      this.attempts++;
      if (this.attempts > 30) { this.closed = true; return this.emit('close'); }
      if (this.attempts === 1 && wasOpen) this.emit('lost');
      setTimeout(() => { if (!this.closed) this.connect().catch(() => this.retry(false)); }, this.attempts === 1 ? 500 : 4000);
    }
    async onSignal(type, from, p) {
      if (type !== 'rtc') return;
      if (p.kind === 'answer' && from === this.hostId) {
        if (this.pc && this.pc.signalingState === 'have-local-offer') await this.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp }).catch(() => {});
      } else if (p.kind !== 'offer') this.emit('signal', from, p);
    }
    send(msg) {
      if (this.dc && this.dc.readyState === 'open') this.dc.send(JSON.stringify(msg));
    }
    close() {
      this.closed = true;
      try { this.pc.close(); } catch {}
      listeners.delete(this.id);
    }
  }

  window.Room = {
    host: (mod, opts = {}) => new HostRoom(mod, opts).start(),
    join: (mod, roomId, hostId, name, opts = {}) => new GuestRoom(mod, roomId, hostId, name, opts).start()
  };
})();
