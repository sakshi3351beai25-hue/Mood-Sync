/**
 * Mood Sync — Sunlight on the cursor
 * The pointer carries a little of the valley's light: a soft butter glow that follows with a
 * slight lag, a trail of pollen sparkles while moving, and a puff of petals on click. Over
 * anything clickable the glow gathers tighter and brighter. The system cursor is never hidden.
 * Runs only with a mouse or trackpad, and never when reduced motion is asked for.
 */

const GLOW_RADIUS = 120;
const GLOW_RADIUS_ACTIVE = 70;
const MAX_PARTICLES = 90;
const INTERACTIVE = 'a, button, summary, input, select, textarea, label, [role="slider"], [role="option"], [tabindex]:not([tabindex="-1"])';

let started = false;

// Started once by the React app after it mounts; safe to call again
export function startCursor() {
  if (started) return;
  started = true;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fine || reduced) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'cursor-light';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;

  const target = { x: -999, y: -999, inside: false, active: false };
  const glow = { x: -999, y: -999, r: GLOW_RADIUS, alpha: 0 };
  const particles = [];
  let lastSpawn = { x: 0, y: 0 };
  let frame = 0;
  let last = performance.now();

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const rand = (a, b) => a + Math.random() * (b - a);

  function spark(x, y, petal = false) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    const angle = rand(0, Math.PI * 2);
    const speed = petal ? rand(40, 110) : rand(6, 22);
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (petal ? 30 : 8),
      life: 0,
      ttl: petal ? rand(0.9, 1.4) : rand(0.5, 0.9),
      size: petal ? rand(4, 7) : rand(1.2, 2.6),
      spin: rand(-4, 4),
      angle: rand(0, Math.PI * 2),
      petal,
      tint: Math.random() < 0.5 ? '255, 214, 222' : '255, 244, 200'
    });
  }

  function wake() {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  function loop(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, width, height);

    // The glow follows with a little lag, and fades in and out with the pointer
    const k = 1 - Math.exp(-dt * 14);
    glow.x += (target.x - glow.x) * k;
    glow.y += (target.y - glow.y) * k;
    glow.r += ((target.active ? GLOW_RADIUS_ACTIVE : GLOW_RADIUS) - glow.r) * (1 - Math.exp(-dt * 10));
    glow.alpha += ((target.inside ? (target.active ? 0.7 : 0.45) : 0) - glow.alpha) * (1 - Math.exp(-dt * 8));

    if (glow.alpha > 0.005) {
      const g = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.r);
      g.addColorStop(0, `rgba(255, 238, 180, ${glow.alpha})`);
      g.addColorStop(0.45, `rgba(255, 226, 150, ${glow.alpha * 0.4})`);
      g.addColorStop(1, 'rgba(255, 226, 150, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(glow.x - glow.r, glow.y - glow.r, glow.r * 2, glow.r * 2);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.ttl) { particles.splice(i, 1); continue; }
      const fade = 1 - p.life / p.ttl;
      p.vx *= 1 - dt * 1.8;
      p.vy = p.vy * (1 - dt * 1.8) + (p.petal ? 60 : 6) * dt; // petals fall, pollen floats
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      if (p.petal) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(1, 0.55);
        ctx.fillStyle = `rgba(${p.tint}, ${0.9 * fade})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const r = p.size * 3;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, `rgba(255, 252, 230, ${0.95 * fade})`);
        g.addColorStop(0.35, `rgba(255, 230, 150, ${0.45 * fade})`);
        g.addColorStop(1, 'rgba(255, 230, 150, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
    }

    const settled = !target.inside && glow.alpha < 0.005;
    if (!(settled && particles.length === 0)) frame = requestAnimationFrame(loop);
  }

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (!target.inside) {
      // Arriving: start the glow where the pointer is rather than sliding in from afar
      glow.x = e.clientX;
      glow.y = e.clientY;
      lastSpawn = { x: e.clientX, y: e.clientY };
    }
    target.x = e.clientX;
    target.y = e.clientY;
    target.inside = true;
    target.active = Boolean(e.target instanceof Element && e.target.closest(INTERACTIVE));
    // A sparkle every ~14px of travel: a trail, not a spray
    const dx = e.clientX - lastSpawn.x;
    const dy = e.clientY - lastSpawn.y;
    if (dx * dx + dy * dy > 196) {
      spark(e.clientX, e.clientY);
      lastSpawn = { x: e.clientX, y: e.clientY };
    }
    wake();
  }, { passive: true });

  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    for (let i = 0; i < 7; i++) spark(e.clientX, e.clientY, true);
    wake();
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', () => { target.inside = false; wake(); });
  window.addEventListener('blur', () => { target.inside = false; wake(); });
  window.addEventListener('resize', resize);
  resize();
}
