import { createDismissFsm } from './domain-routines.js';
import {
  invokeHideOverlay,
  invokeOverlayPresented,
  invokeOverlayReady,
  listenRoutineTrigger
} from './infra-tauri.js';
import {
  setOverlayMuted,
  startOverlayAudio,
  startPouringSound,
  stopOverlayAudio,
  stopPouringSound,
  updatePouringProgress
} from './overlay-audio.js';

const fsm = createDismissFsm({ armingMs: 400, holdMs: 2150 });

let currentGenerationId = 0;
let sessionMuted = false;
let rafId = null;
let waveIntervalId = null;
let liveTimeoutId = null;
let visualProgress = 0;
let agitation = 0;
let holdElapsed = 0;
let lastSurgeIndex = -1;
let wasHolding = false;
let isCompletingDismiss = false;
let lastFrameTime = 0;
const bubbles = [];
const droplets = [];

function spawnRockCrashSplash(frontX, height, width) {
  const count = 11;
  for (let i = 0; i < count && droplets.length < 48; i += 1) {
    const upward = -85 - Math.random() * 145;
    const spreadX = (Math.random() - 0.35) * 95;
    droplets.push({
      x: Math.min(width - 4, Math.max(8, frontX - 6 + (Math.random() - 0.5) * 14)),
      y: height * (0.28 + Math.random() * 0.32),
      vx: spreadX,
      vy: upward,
      r: 1.0 + Math.random() * 2.1,
      alpha: 0.7 + Math.random() * 0.28,
      dark: Math.random() < 0.72
    });
  }
  for (let i = 0; i < 6 && bubbles.length < 46; i += 1) {
    bubbles.push({
      x: Math.max(8, frontX - 10 - Math.random() * 36),
      y: height * (0.35 + Math.random() * 0.55),
      r: 1.0 + Math.random() * 2.0,
      vy: 28 + Math.random() * 38,
      vx: -35 - Math.random() * 45,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.4 + Math.random() * 0.45
    });
  }
}

function computeCrashingWaveY(xNorm, frontNorm, height, timeSec, phaseShift, agi, surgeImpact) {
  const finishLift = Math.max(0, (frontNorm - 0.88) / 0.12);
  const baseTop = height * (0.24 - 0.06 * agi) * (1 - finishLift);

  // Asymmetric sharp trochoidal waves racing forward and slapping upward
  const wavePhaseA = xNorm * 17.5 - timeSec * (5.2 + 2.4 * agi) + phaseShift;
  const wavePhaseB = xNorm * 29.0 - timeSec * (8.4 + 3.0 * agi) + phaseShift * 1.4;
  const wavePhaseC = xNorm * 44.0 + timeSec * 6.5 + phaseShift;

  // Sharp crests, broader troughs
  const sharpA = Math.pow(0.5 + 0.5 * Math.sin(wavePhaseA), 1.65) * 2 - 1;
  const sharpB = Math.pow(0.5 + 0.5 * Math.sin(wavePhaseB), 1.4) * 2 - 1;
  const chopC = Math.cos(wavePhaseC);

  const amp = height * (0.04 + 0.17 * agi) * (1 - finishLift * 0.85);
  let y = baseTop + sharpA * amp + sharpB * (amp * 0.52) + chopC * (amp * 0.22);

  // Leading rock-impact crest surges upward right before plunging down the front face
  if (frontNorm < 0.992) {
    const distFromFront = frontNorm - xNorm;
    const tipWidth = Math.min(0.14, Math.max(0.05, frontNorm * 0.45));
    const impactBand = tipWidth * 1.9;
    if (distFromFront >= tipWidth && distFromFront < impactBand) {
      const crestT = 1 - (distFromFront - tipWidth) / (impactBand - tipWidth);
      y -= Math.sin(crestT * Math.PI) * height * (0.14 * agi + 0.14 * surgeImpact);
    } else if (distFromFront < tipWidth && tipWidth > 0.001) {
      const dropT = Math.max(0, Math.min(1, 1 - distFromFront / tipWidth));
      y += (height - y) * Math.pow(dropT, 1.45);
    }
  }

  return Math.max(0, Math.min(height, y));
}

function updateAndRenderLiquid(progress, nowMs, isHolding) {
  const pill = document.getElementById('holdPill');
  const fill = document.getElementById('holdFill');
  const canvas = document.getElementById('liquidCanvas');
  if (!pill || !fill || !canvas) return;

  const dt = lastFrameTime ? Math.min(0.05, (nowMs - lastFrameTime) / 1000) : 0.016;
  lastFrameTime = nowMs;

  if (isHolding) {
    holdElapsed += dt;
    agitation = Math.min(1, agitation + dt * 5.5);
  } else {
    holdElapsed = 0;
    lastSurgeIndex = -1;
    agitation = Math.max(0, agitation - dt * 3.2);
  }

  // Intense periodic crashing wave surges every ~380ms while holding keyboard
  const surgePeriod = 0.38;
  const surgeIndex = isHolding ? Math.floor(holdElapsed / surgePeriod) : -1;
  const surgePhase = isHolding ? (holdElapsed % surgePeriod) / surgePeriod : 1;
  const surgeImpact = isHolding ? Math.max(0, 1 - surgePhase * 2.2) : 0;

  if (isHolding || progress >= visualProgress) {
    const wavePush = isHolding && progress > 0.02 && progress < 0.95
      ? Math.sin(surgePhase * Math.PI * 2) * 0.014
      : 0;
    visualProgress = Math.max(0, Math.min(1, progress + wavePush));
  } else {
    visualProgress = Math.max(0, visualProgress - dt * 2.6);
  }

  const pct = Math.round(visualProgress * 1000) / 10;
  pill.style.setProperty('--hold-pct', `${pct}%`);
  pill.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
  pill.classList.toggle('is-holding', isHolding);

  const width = canvas.clientWidth || pill.clientWidth || 520;
  const height = canvas.clientHeight || pill.clientHeight || 58;
  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(width * dpr);
  const targetH = Math.round(height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (isHolding && surgeIndex > lastSurgeIndex && visualProgress > 0.04 && visualProgress < 0.97) {
    lastSurgeIndex = surgeIndex;
    spawnRockCrashSplash(visualProgress * width, height, width);
  }

  if (visualProgress <= 0.002 && droplets.length === 0) {
    bubbles.length = 0;
    fill.style.clipPath = 'inset(0 100% 0 0)';
    return;
  }

  const timeSec = nowMs / 1000;
  const frontNorm = Math.min(1, visualProgress);
  const frontX = frontNorm * width;
  const samples = Math.max(28, Math.round(frontNorm * 72));

  const backPoints = [];
  const fgPoints = [];
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const xNorm = t * frontNorm;
    const x = xNorm * width;
    backPoints.push({
      x,
      xNorm,
      y: Math.max(0, computeCrashingWaveY(xNorm, frontNorm, height, timeSec, 2.2, agitation * 0.95, surgeImpact * 0.8) - 3.5)
    });
    fgPoints.push({
      x,
      xNorm,
      y: computeCrashingWaveY(xNorm, frontNorm, height, timeSec, 0, agitation, surgeImpact)
    });
  }

  // Sync white text mask directly to the crashing wave boundary
  if (frontNorm >= 0.992) {
    fill.style.clipPath = 'inset(0 0 0 0)';
  } else if (fgPoints.length > 1) {
    const poly = [];
    for (const pt of fgPoints) {
      poly.push(`${(pt.xNorm * 100).toFixed(2)}% ${((pt.y / height) * 100).toFixed(2)}%`);
    }
    poly.push(`${(frontNorm * 100).toFixed(2)}% 100%`, '0% 100%');
    fill.style.clipPath = `polygon(${poly.join(', ')})`;
  }

  if (frontNorm > 0.004) {
    // 1) Back turbulent ocean swell (grey-slate 3D depth)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const pt of backPoints) ctx.lineTo(pt.x, pt.y);
    ctx.lineTo(frontX, height);
    ctx.closePath();
    const backGrad = ctx.createLinearGradient(0, 0, 0, height);
    backGrad.addColorStop(0, '#444444');
    backGrad.addColorStop(0.4, '#1F1F1F');
    backGrad.addColorStop(1, '#080808');
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.restore();

    // 2) Main intense black sea wave
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const pt of fgPoints) ctx.lineTo(pt.x, pt.y);
    ctx.lineTo(frontX, height);
    ctx.closePath();

    const seaGrad = ctx.createLinearGradient(0, 0, 0, height);
    seaGrad.addColorStop(0, '#1D1D1D');
    seaGrad.addColorStop(0.24, '#0D0D0D');
    seaGrad.addColorStop(1, '#030303');
    ctx.fillStyle = seaGrad;
    ctx.fill();

    ctx.clip();

    // Churning internal wave ribs & foam streaks
    ctx.beginPath();
    fgPoints.forEach((pt, idx) => {
      const yy = pt.y + 3 + Math.sin(pt.xNorm * 24 - timeSec * 8) * 2.2;
      if (idx === 0) ctx.moveTo(pt.x, yy);
      else ctx.lineTo(pt.x, yy);
    });
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 + 0.1 * agitation})`;
    ctx.stroke();

    // Continuous turbulent bubbles swept in the undertow
    const bubbleChance = isHolding ? 0.72 : 0.1;
    if (bubbles.length < 46 && frontX > 16 && Math.random() < bubbleChance) {
      bubbles.push({
        x: Math.max(8, frontX - 6 - Math.random() * Math.min(110, frontX * 0.75)),
        y: height * (0.38 + Math.random() * 0.58),
        r: 0.9 + Math.random() * 2.1,
        vy: 18 + Math.random() * 34,
        vx: (isHolding ? -16 : 0) + (Math.random() - 0.5) * 26,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.45
      });
    }

    for (let i = bubbles.length - 1; i >= 0; i -= 1) {
      const b = bubbles[i];
      b.y -= b.vy * dt;
      b.x += (b.vx + Math.sin(timeSec * 8 + b.phase) * 14) * dt;
      b.alpha -= dt * 0.36;
      if (b.y < 3 || b.alpha <= 0.02) {
        bubbles.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${b.alpha * 0.34})`;
      ctx.fill();
      ctx.lineWidth = 0.75;
      ctx.strokeStyle = `rgba(255, 255, 255, ${b.alpha * 0.85})`;
      ctx.stroke();
    }

    ctx.restore();

    // Bright breaking whitewater crest along wave ridges
    if (frontNorm > 0.02 && frontNorm < 0.992) {
      ctx.save();
      ctx.beginPath();
      fgPoints.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.lineWidth = 1.6 + agitation * 0.9;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.32 + agitation * 0.28})`;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3) Airborne splash droplets bursting forward/upward when waves crash into the front
  for (let i = droplets.length - 1; i >= 0; i -= 1) {
    const d = droplets[i];
    d.vy += 420 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.alpha -= dt * 1.65;

    if (d.y > height + 4 || d.alpha <= 0.02) {
      droplets.splice(i, 1);
      continue;
    }

    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.dark
      ? `rgba(10, 10, 10, ${d.alpha})`
      : `rgba(255, 255, 255, ${d.alpha})`;
    ctx.fill();
  }
}

function updateFocusIndicator() {
  const hint = document.getElementById('focusHint');
  if (!hint) return;
  const focused = document.hasFocus();
  hint.classList.toggle('is-unfocused', !focused);
}

function updateMuteUi(muted) {
  const label = document.getElementById('muteBtnLabel');
  if (label) {
    label.textContent = muted ? 'Activar sonido' : 'Silenciar';
  }
}

function stopAnimations() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (waveIntervalId !== null) {
    clearInterval(waveIntervalId);
    waveIntervalId = null;
  }
  if (liveTimeoutId !== null) {
    clearTimeout(liveTimeoutId);
    liveTimeoutId = null;
  }
  document.getElementById('emblemMark')?.classList.remove('is-live');
  document.getElementById('emblemWaves')?.classList.remove('is-live');
}

function runChoreography(titleText, scheduledTime, noteText) {
  stopAnimations();

  const timeEl = document.getElementById('routineTime');
  const titleEl = document.getElementById('routineTitle');
  const noteEl = document.getElementById('routineNote');
  const ring = document.getElementById('emblemRing');
  const arc = document.getElementById('cloudArc');
  const lobe = document.getElementById('cloudLobe');

  if (timeEl) {
    timeEl.textContent = scheduledTime || '13:00';
    timeEl.animate(
      [
        { opacity: 0, transform: 'scale(0.86) translateY(8px)' },
        { opacity: 1, transform: 'scale(1.03) translateY(0)', offset: 0.65 },
        { opacity: 1, transform: 'scale(1) translateY(0)' }
      ],
      { duration: 480, delay: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' }
    );
  }

  if (ring) {
    ring.style.strokeDasharray = '100 100';
    ring.animate(
      [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }],
      { duration: 750, delay: 80, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'backwards' }
    );
  }

  [arc, lobe].forEach((path, idx) => {
    if (!path) return;
    path.style.strokeDasharray = '100 100';
    path.animate(
      [{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }],
      { duration: 720, delay: 180 + idx * 240, easing: 'cubic-bezier(0.5, 0, 0.3, 1)', fill: 'backwards' }
    );
  });

  liveTimeoutId = setTimeout(() => {
    document.getElementById('emblemMark')?.classList.add('is-live');
    document.getElementById('emblemWaves')?.classList.add('is-live');
  }, 950);

  if (titleEl) {
    titleEl.innerHTML = '';
    const chars = [...String(titleText || 'Rutina')];
    const spans = chars.map((ch, idx) => {
      const span = document.createElement('span');
      span.className = 'ch';
      span.textContent = ch;
      span.animate(
        [
          { opacity: 0, transform: 'scale(0)' },
          { opacity: 1, transform: 'scale(1.28)', offset: 0.6 },
          { opacity: 1, transform: 'scale(1)' }
        ],
        { duration: 420, delay: 280 + idx * 45, easing: 'ease-out', fill: 'backwards' }
      );
      titleEl.appendChild(span);
      return span;
    });

    waveIntervalId = setInterval(() => {
      spans.forEach((s, i) => {
        s.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.45 }, { transform: 'scale(1)' }],
          { duration: 320, delay: i * 55, easing: 'ease-out' }
        );
      });
    }, 6400);
  }

  if (noteEl) {
    noteEl.textContent = noteText || '';
    if (noteText) {
      noteEl.animate(
        [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 400, delay: 500, easing: 'ease-out', fill: 'backwards' }
      );
    }
  }
}

async function completeDismiss(byWaterHold = false) {
  if (isCompletingDismiss) return;
  isCompletingDismiss = true;
  const genId = currentGenerationId;
  stopAnimations();
  if (wasHolding) {
    stopPouringSound(byWaterHold);
    wasHolding = false;
  }
  visualProgress = 1;
  updateAndRenderLiquid(1, performance.now(), false);
  document.body.classList.remove('overlay-active');
  fsm.reset();

  if (byWaterHold) {
    // Allow the remaining 240ms natural ending of the 2.40s edited agua.mp3 to finish during fade-out
    await new Promise((resolve) => setTimeout(resolve, 240));
  }
  stopOverlayAudio(genId, 200);
  await invokeHideOverlay(genId);
}

function startFrameLoop() {
  lastFrameTime = performance.now();
  const step = () => {
    const nowMs = performance.now();
    const phase = fsm.tick(nowMs);
    const isHolding = phase === 'holding';
    const progress = fsm.getProgress(nowMs);

    if (isHolding && !wasHolding) {
      wasHolding = true;
      startPouringSound();
    } else if (!isHolding && wasHolding && phase !== 'dismissing') {
      wasHolding = false;
      stopPouringSound(false);
    }

    if (isHolding) {
      updatePouringProgress(progress);
    }

    updateAndRenderLiquid(progress, nowMs, isHolding);
    updateFocusIndicator();

    if (phase === 'dismissing') {
      void completeDismiss(true);
      return;
    }
    if (phase !== 'hidden') {
      rafId = requestAnimationFrame(step);
    }
  };
  rafId = requestAnimationFrame(step);
}

async function handleRoutineTrigger(payload) {
  if (!payload) return;
  const genId = Number(payload.generationId || Date.now());
  currentGenerationId = genId;
  sessionMuted = !payload.soundEnabled;
  visualProgress = 0;
  agitation = 0;
  holdElapsed = 0;
  lastSurgeIndex = -1;
  wasHolding = false;
  isCompletingDismiss = false;
  bubbles.length = 0;
  droplets.length = 0;

  updateAndRenderLiquid(0, performance.now(), false);
  updateMuteUi(sessionMuted);
  updateFocusIndicator();

  fsm.trigger(performance.now());

  void startOverlayAudio({
    volume: typeof payload.volume === 'number' ? payload.volume : 0.7,
    muted: sessionMuted,
    generationId: genId
  });

  // Never gate invokeOverlayPresented inside requestAnimationFrame:
  // Windows WebView2 pauses rAF while the window starts with visible(false).
  document.body.classList.add('overlay-active');
  await invokeOverlayPresented(genId);
  runChoreography(payload.title, payload.scheduledTime, payload.note);
  startFrameLoop();
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
  }
  fsm.onKeyDown({
    code: e.code,
    repeat: e.repeat,
    focused: document.hasFocus(),
    nowMs: performance.now()
  });
}, true);

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
  }
  fsm.onKeyUp({ code: e.code });
}, true);

window.addEventListener('blur', () => {
  fsm.onFocusLost();
  if (wasHolding) {
    wasHolding = false;
    stopPouringSound(false);
  }
  updateFocusIndicator();
});

window.addEventListener('focus', updateFocusIndicator);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    fsm.onFocusLost();
    if (wasHolding) {
      wasHolding = false;
      stopPouringSound(false);
    }
  }
});

window.addEventListener('DOMContentLoaded', async () => {
  const muteBtn = document.getElementById('muteBtn');
  const closeBtn = document.getElementById('closeBtn');

  [muteBtn, closeBtn].forEach((btn) => {
    btn?.addEventListener('mousedown', (e) => e.preventDefault());
  });

  muteBtn?.addEventListener('click', () => {
    sessionMuted = !sessionMuted;
    setOverlayMuted(sessionMuted);
    updateMuteUi(sessionMuted);
    muteBtn.blur();
  });

  closeBtn?.addEventListener('click', () => {
    closeBtn.blur();
    fsm.forceDismiss();
    void completeDismiss(false);
  });

  document.getElementById('overlayBackdrop')?.addEventListener('click', () => {
    updateFocusIndicator();
  });

  await listenRoutineTrigger(handleRoutineTrigger);
  const pending = await invokeOverlayReady();
  if (pending) {
    await handleRoutineTrigger(pending);
  }
});
