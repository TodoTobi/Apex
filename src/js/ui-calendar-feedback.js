let audioCtx = null;

function getAudioContext(enabled) {
  if (!enabled) return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays synthesized tactile calendar feedback using Web Audio API.
 * @param {'pickup' | 'tick' | 'land' | 'delete'} type
 * @param {boolean} enabled
 */
export function playCalendarSound(type, enabled = true) {
  const ctx = getAudioContext(enabled);
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'pickup') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.065);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (type === 'tick') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(720, now + 0.018);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      osc.start(now);
      osc.stop(now + 0.022);
    } else if (type === 'land') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, now);
      osc.frequency.setValueAtTime(987.77, now + 0.055);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.21);
    } else if (type === 'delete') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.11);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  } catch {
    // Ignore audio context errors when autoplay or audio device is unavailable
  }
}

/**
 * Spawns a radial burst of micro-sparkle particles at viewport coordinates `(x, y)`.
 * @param {number} x
 * @param {number} y
 * @param {string} color
 * @param {boolean} enabled
 */
export function spawnCalendarSparks(x, y, color, enabled = true) {
  if (!enabled) return;
  const glyphs = ['✦', '•', '★', '•', '✦', '•'];

  glyphs.forEach((glyph, i) => {
    const el = document.createElement('div');
    el.className = 'spark-dot';
    el.textContent = glyph;
    el.style.color = color;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.body.appendChild(el);

    const angle = (Math.PI * 2 * i) / glyphs.length + Math.random() * 0.35;
    const dist = 22 + Math.random() * 18;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;

    const cleanup = () => el.remove();
    const fallbackTimer = setTimeout(cleanup, 500);

    try {
      const anim = el.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0.95 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.1)`, opacity: 0 }
        ],
        { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
      anim.onfinish = () => {
        clearTimeout(fallbackTimer);
        cleanup();
      };
    } catch {
      clearTimeout(fallbackTimer);
      cleanup();
    }
  });
}
