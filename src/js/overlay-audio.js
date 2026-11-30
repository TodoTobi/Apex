let activeSession = null;

function createTimeout(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stopPouringNodes(session, fadeMs = 85) {
  const pour = session?.pouring;
  if (!pour) return;
  session.pouring = null;

  if (pour.type === 'html-audio') {
    const el = pour.audioEl;
    if (el) {
      el.pause();
      try { el.currentTime = 0; } catch {}
    }
    return;
  }

  const cleanup = () => {
    try { pour.src.stop(); } catch {}
    try { pour.src.disconnect(); } catch {}
    try { pour.pourGain.disconnect(); } catch {}
  };

  if (!session.ctx || fadeMs <= 0) {
    cleanup();
    return;
  }

  try {
    const now = session.ctx.currentTime;
    const current = Math.max(pour.pourGain.gain.value, 0.0001);
    pour.pourGain.gain.cancelScheduledValues(now);
    pour.pourGain.gain.setValueAtTime(current, now);
    pour.pourGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
  } catch {}

  setTimeout(cleanup, fadeMs + 25);
}

function disposeAudioSession(session) {
  if (!session || session.disposed) return;
  session.disposed = true;
  stopPouringNodes(session, 0);
  if (session.chimeTimer) {
    clearInterval(session.chimeTimer);
    session.chimeTimer = null;
  }
  if (session.disposeTimer) {
    clearTimeout(session.disposeTimer);
    session.disposeTimer = null;
  }
  if (session.ctx) {
    session.ctx.close().catch(() => {});
  }
}

function playSoftChimeChord(ctx, destination, freqs, spacing = 0.095, peakGain = 0.07) {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, now);
  filter.connect(destination);

  freqs.forEach((freq, idx) => {
    const t = now + idx * spacing;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, t);

    overtoneGain.gain.setValueAtTime(0.08, t);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peakGain, t + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(filter);

    osc.start(t);
    overtone.start(t);
    osc.stop(t + 1.4);
    overtone.stop(t + 1.4);
  });
}

async function preloadWaterBuffer(session) {
  try {
    const res = await fetch('assets/agua.mp3');
    if (!res.ok) return;
    const arr = await res.arrayBuffer();
    if (session.disposed || activeSession !== session) return;
    const decoded = await session.ctx.decodeAudioData(arr);
    if (!session.disposed && activeSession === session) {
      session.waterBuffer = decoded;
    }
  } catch {}
}

/**
 * Starts the crystal-chime alert audio session and preloads `assets/agua.mp3`.
 * @param {{ volume?: number, muted?: boolean, generationId: number }} opts
 */
export async function startOverlayAudio({ volume = 0.7, muted = false, generationId }) {
  if (activeSession && activeSession.generationId !== generationId) {
    disposeAudioSession(activeSession);
    activeSession = null;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  const ctx = new AudioCtx();
  const masterGain = ctx.createGain();
  const rawVol = Math.max(0, Math.min(1, volume));
  const baseVol = rawVol * 0.45;
  masterGain.gain.setValueAtTime(muted ? 0 : Math.max(baseVol, 0.0001), ctx.currentTime);
  masterGain.connect(ctx.destination);

  const fallbackAudio = new Audio('assets/agua.mp3');
  fallbackAudio.preload = 'auto';
  fallbackAudio.volume = muted ? 0 : rawVol;

  const session = {
    generationId,
    ctx,
    masterGain,
    rawVolume: rawVol,
    baseVolume: baseVol,
    muted: Boolean(muted),
    waterBuffer: null,
    fallbackAudio,
    pouring: null,
    chimeTimer: null,
    disposeTimer: null,
    disposed: false
  };
  activeSession = session;

  void preloadWaterBuffer(session);

  if (ctx.state === 'suspended') {
    try {
      await Promise.race([ctx.resume(), createTimeout(400)]);
    } catch {}
  }

  if (session.disposed || activeSession !== session) return;

  playSoftChimeChord(ctx, masterGain, [523.25, 659.25, 783.99, 1174.66], 0.095, 0.07);

  session.chimeTimer = setInterval(() => {
    if (!session.disposed && !session.pouring && ctx.state === 'running') {
      playSoftChimeChord(ctx, masterGain, [587.33, 880.0], 0.14, 0.045);
    }
  }, 3400);
}

/**
 * Plays the real pouring water track (`assets/agua.mp3`) synced to filling up to 100%.
 */
export function startPouringSound() {
  const session = activeSession;
  if (!session || session.disposed || session.pouring) return;

  const { ctx, masterGain, waterBuffer, fallbackAudio, rawVolume, muted } = session;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  if (waterBuffer) {
    const now = ctx.currentTime;
    const pourGain = ctx.createGain();
    // Boost normalized relative to mean_volume (-27.8 dB) while respecting user slider
    pourGain.gain.setValueAtTime(0.0001, now);
    pourGain.gain.exponentialRampToValueAtTime(1.45, now + 0.08);
    pourGain.connect(masterGain);

    const src = ctx.createBufferSource();
    src.buffer = waterBuffer;
    src.connect(pourGain);

    // Play the seamlessly edited 2.40s agua.mp3 from start (0.00s) through natural end
    src.start(now, 0);

    session.pouring = {
      type: 'buffer',
      src,
      pourGain
    };
    return;
  }

  // Fallback to HTMLAudioElement if decodeAudioData hasn't finished yet
  try {
    fallbackAudio.currentTime = 0;
  } catch {}
  fallbackAudio.volume = muted ? 0 : rawVolume;
  fallbackAudio.play().catch(() => {});
  session.pouring = {
    type: 'html-audio',
    audioEl: fallbackAudio
  };
}

/**
 * Gently swells pouring water amplitude across the 0 -> 100% fill.
 * @param {number} progress
 */
export function updatePouringProgress(progress) {
  const session = activeSession;
  const pour = session?.pouring;
  if (!pour || session.disposed || pour.type !== 'buffer') return;

  const clamped = Math.max(0, Math.min(1, progress));
  const now = session.ctx.currentTime;
  const target = 1.3 + clamped * 0.55;
  pour.pourGain.gain.setTargetAtTime(target, now, 0.04);
}

/**
 * Stops the pouring water sound cleanly (allowing the natural 2.40s tail on completion).
 * @param {boolean} completed
 */
export function stopPouringSound(completed = false) {
  const session = activeSession;
  if (!session || !session.pouring) return;
  if (completed) {
    // Detach reference without abruptly stopping so the edited tail finishes during window fade-out
    session.pouring = null;
    return;
  }
  stopPouringNodes(session, 90);
}

/**
 * Mutes or unmutes the currently playing overlay audio session.
 * @param {boolean} muted
 */
export function setOverlayMuted(muted) {
  if (!activeSession || activeSession.disposed) return;
  activeSession.muted = Boolean(muted);
  const { ctx, masterGain, baseVolume, fallbackAudio, rawVolume } = activeSession;
  const now = ctx.currentTime;
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setTargetAtTime(muted ? 0 : baseVolume, now, 0.035);
  if (fallbackAudio) {
    fallbackAudio.volume = muted ? 0 : rawVolume;
  }
}

/**
 * Schedules an exponential fade-out and async disposal scoped to `generationId`.
 * @param {number} generationId
 * @param {number} fadeMs
 */
export function stopOverlayAudio(generationId, fadeMs = 180) {
  const session = activeSession;
  if (!session || session.generationId !== generationId || session.disposed) return;

  stopPouringNodes(session, Math.min(fadeMs, 160));
  if (session.chimeTimer) {
    clearInterval(session.chimeTimer);
    session.chimeTimer = null;
  }

  const { ctx, masterGain } = session;
  try {
    const now = ctx.currentTime;
    const currentVal = Math.max(masterGain.gain.value, 0.0001);
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(currentVal, now);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeMs / 1000);
  } catch {}

  session.disposeTimer = setTimeout(() => {
    disposeAudioSession(session);
    if (activeSession === session) {
      activeSession = null;
    }
  }, fadeMs + 50);
}
