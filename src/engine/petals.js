/**
 * Mood Sync — Petals in front
 * A handful of petals drift over the glass sheets, so the valley's breeze reaches the page
 * itself and not only the scenery behind it. Kept sparse on purpose: a dozen at most, never
 * over the header, mini player or dialogs, and never in the way of a click.
 */

const COUNT_WIDE = 12;
const COUNT_NARROW = 7;
const FRAME_MS = 1000 / 30;

let started = false;

// Started once by the React app after it mounts; safe to call again
export function startPetals() {
  if (started) return;
  started = true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'petals';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let petals = [];

  const rand = (a, b) => a + Math.random() * (b - a);

  function spawn(anywhere) {
    return {
      x: anywhere ? rand(0, width) : rand(-60, width * 0.6),
      y: anywhere ? rand(0, height) : rand(-80, -20),
      size: rand(5, 11),
      vx: rand(14, 30),         // px per second, a breeze from the left
      vy: rand(22, 42),
      spin: rand(-1.4, 1.4),
      angle: rand(0, Math.PI * 2),
      flutter: rand(0, Math.PI * 2),
      tint: Math.random() < 0.6 ? [255, 214, 222] : [255, 250, 244],
      alpha: rand(0.55, 0.85)
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = width < 768 ? COUNT_NARROW : COUNT_WIDE;
    while (petals.length < count) petals.push(spawn(true));
    petals.length = count;
  }

  function drawPetal(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    // Turning in the air: the petal narrows as it tips edge-on
    ctx.scale(1, 0.45 + 0.4 * Math.abs(Math.sin(p.flutter)));
    const [r, g, b] = p.tint;
    const grad = ctx.createRadialGradient(-p.size * 0.2, -p.size * 0.2, 0, 0, 0, p.size);
    grad.addColorStop(0, `rgba(255, 255, 255, ${p.alpha})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${p.alpha * 0.85})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let last = performance.now();
  let lastDraw = 0;
  let frame = 0;

  function loop(now) {
    frame = 0;
    if (now - lastDraw >= FRAME_MS) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      lastDraw = now;
      ctx.clearRect(0, 0, width, height);
      petals.forEach((p, i) => {
        p.flutter += dt * 2.2;
        p.angle += p.spin * dt;
        p.x += (p.vx + Math.sin(p.flutter) * 18) * dt;
        p.y += p.vy * dt;
        if (p.y > height + 30 || p.x > width + 40) petals[i] = spawn(false);
        drawPetal(petals[i]);
      });
    }
    if (!document.hidden) frame = requestAnimationFrame(loop);
  }

  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  });
  frame = requestAnimationFrame(loop);
}
