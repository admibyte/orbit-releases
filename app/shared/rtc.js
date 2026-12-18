// Gemeinsame WebRTC-Hilfen für Sender und Zuschauer.
// Wir sammeln alle Verbindungswege (ICE-Kandidaten) und schicken sie in einer Nachricht.
window.rtc = {
  async createPeer() {
    const cfg = await window.orbit.config();
    return new RTCPeerConnection({ iceServers: cfg.iceServers });
  },
  waitForIce(pc, timeoutMs = 4000) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => pc.iceGatheringState === 'complete' && done();
      pc.addEventListener('icegatheringstatechange', check);
      setTimeout(done, timeoutMs);
    });
  }
};
