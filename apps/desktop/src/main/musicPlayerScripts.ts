/**
 * Scripts that run inside the YouTube player page. They are sent as text, so nothing here may use
 * TypeScript syntax inside the templates: one such leftover once broke the whole player.
 */

export interface PlayerState {
  paused: boolean;
  /** What the person playing the music hears, 0 to 100. Listeners are not affected. */
  volume: number;
}

/** JSON is valid JavaScript; `<` is escaped so the text can never close a script tag. */
function literal(value: unknown): string {
  return JSON.stringify(value ?? null).replace(/</g, '\\u003c');
}

/** Installs the player once per page. Safe to run again. */
export const INSTALL_SCRIPT = `
(function () {
  if (window.__eqo) return;
  const DEFAULT_ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  const eqo = {
    state: { paused: false, volume: 75 },
    peers: new Map(),
    capture: null,
    isAd: false,
    seekTo: null,
  };
  window.__eqo = eqo;

  const player = () => document.getElementById('movie_player');
  const video = () => document.querySelector('video');
  const signal = (toUserId, data) =>
    console.log('__ECHO_BOT_SIGNAL__:' + JSON.stringify({ toUserId, signal: data }));

  function setAd(isAd) {
    if (eqo.isAd === isAd) return;
    eqo.isAd = isAd;
    console.log('__ECHO_AD__:' + isAd);
  }

  function adIsShowing() {
    const mp = player();
    return Boolean(
      mp && (mp.classList.contains('ad-showing') || mp.classList.contains('ad-interrupting')),
    );
  }

  function skipAd(v) {
    if (v && Number.isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration;
    const button = document.querySelector(
      '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern',
    );
    if (button) button.click();
  }

  /** The audio sent to listeners. A new song ends the old capture, so it is taken again. */
  function audioTrack() {
    const v = video();
    if (!v || !v.currentSrc || v.readyState < 2 || typeof v.captureStream !== 'function') return null;
    if (!eqo.capture || eqo.capture.video !== v || eqo.capture.src !== v.currentSrc) {
      if (eqo.capture) eqo.capture.stream.getTracks().forEach((t) => t.stop());
      eqo.capture = { video: v, src: v.currentSrc, stream: v.captureStream() };
      eqo.capture.stream.getVideoTracks().forEach((t) => t.stop());
    }
    return eqo.capture.stream.getAudioTracks().find((t) => t.readyState === 'live') || null;
  }

  function syncListeners() {
    if (eqo.peers.size === 0) return;
    const track = audioTrack();
    if (!track) return;
    track.enabled = !eqo.isAd;
    for (const peer of eqo.peers.values()) {
      if (peer.sender && peer.sender.track !== track) {
        peer.sender.replaceTrack(track).catch(() => {});
      }
    }
  }

  function tick() {
    const mp = player();
    const v = video();
    const consent = document.querySelector('yt-confirm-dialog-renderer #confirm-button button');
    if (consent) consent.click();

    setAd(adIsShowing());
    if (eqo.isAd) {
      skipAd(v);
      // An ad left paused would keep the song waiting behind it forever.
      if (v && v.paused && !eqo.state.paused) v.play().catch(() => {});
      syncListeners();
      return;
    }
    if (!v) return;

    // Muting the video, or volume 0, would silence the listeners too. The window is muted instead.
    v.muted = false;
    v.volume = Math.max(1, eqo.state.volume) / 100;
    if (mp && typeof mp.isMuted === 'function' && mp.isMuted()) mp.unMute();
    if (eqo.seekTo !== null && v.readyState >= 1) {
      v.currentTime = eqo.seekTo;
      eqo.seekTo = null;
    }
    if (eqo.state.paused) {
      if (!v.paused) v.pause();
    } else if (v.paused && !v.ended) {
      v.play().catch(() => {});
    }
    if (!v.__eqoHooked) {
      v.__eqoHooked = true;
      v.addEventListener('ended', () => {
        if (!adIsShowing()) console.log('__ECHO_ENDED__');
      });
    }
    syncListeners();
  }
  eqo.tick = tick;
  setInterval(tick, 250);

  function removePeer(userId) {
    const peer = eqo.peers.get(userId);
    if (!peer) return;
    eqo.peers.delete(userId);
    peer.pc.close();
  }
  eqo.removePeer = removePeer;

  async function answer(userId, sdp, iceServers) {
    removePeer(userId);
    const pc = new RTCPeerConnection({
      iceServers: Array.isArray(iceServers) && iceServers.length > 0 ? iceServers : DEFAULT_ICE,
    });
    const peer = { pc, sender: null, candidates: [], isReady: false };
    eqo.peers.set(userId, peer);
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !candidate.candidate) return;
      signal(userId, {
        type: 'candidate',
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid,
        sdpMLineIndex: candidate.sdpMLineIndex,
      });
    };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const audio = pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
    if (audio) {
      // Send only: the listener's microphone is neither wanted nor received here.
      audio.direction = 'sendonly';
      peer.sender = audio.sender;
    }
    syncListeners();
    await pc.setLocalDescription(await pc.createAnswer());
    signal(userId, { type: 'answer', sdp: pc.localDescription.sdp });
    peer.isReady = true;
    for (const candidate of peer.candidates) await pc.addIceCandidate(candidate).catch(() => {});
    peer.candidates = [];
  }

  eqo.handleSignal = async (userId, data, iceServers) => {
    try {
      if (data.type === 'offer') {
        await answer(userId, data.sdp, iceServers);
      } else if (data.type === 'candidate' && data.candidate) {
        const peer = eqo.peers.get(userId);
        if (!peer) return;
        const candidate = {
          candidate: data.candidate,
          sdpMid: data.sdpMid,
          sdpMLineIndex: data.sdpMLineIndex,
        };
        if (peer.isReady) await peer.pc.addIceCandidate(candidate);
        else peer.candidates.push(candidate);
      }
    } catch (err) {
      console.warn('[Echo bot] signal failed: ' + err);
    }
  };
})();
`;

export function setStateScript(state: PlayerState, seekTo?: number): string {
  const seek = seekTo === undefined ? '' : `eqo.seekTo = ${literal(seekTo)};`;
  return `(function () {
  const eqo = window.__eqo;
  if (!eqo) return;
  eqo.state = ${literal(state)};
  ${seek}
  eqo.tick();
})();`;
}

/** Changes the song without reloading the page, which keeps every listener connected. */
export function loadVideoScript(videoId: string, startSeconds: number): string {
  return `(function () {
  const mp = document.getElementById('movie_player');
  if (!window.__eqo || !mp || typeof mp.loadVideoById !== 'function') return false;
  mp.loadVideoById(${literal(videoId)}, ${literal(startSeconds)});
  return true;
})();`;
}

export function handleSignalScript(
  userId: string,
  signal: unknown,
  iceServers: unknown[] | undefined,
): string {
  return `window.__eqo && window.__eqo.handleSignal(${literal(userId)}, ${literal(signal)}, ${literal(iceServers)});`;
}

export function removePeerScript(userId: string): string {
  return `window.__eqo && window.__eqo.removePeer(${literal(userId)});`;
}
