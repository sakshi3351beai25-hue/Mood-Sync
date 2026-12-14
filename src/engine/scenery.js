/**
 * Mood Sync — The scenery
 * A photograph of a lake valley in summer, brought to life in one fragment shader behind the
 * whole page. Scrolling moves a camera down the landscape (hills → sunlit lake → wildflowers)
 * with a slow push-in, and moves the hour from afternoon to golden hour to a peach dusk.
 * The near grass sways, sun glints sparkle on the water, petals and pollen drift across, and
 * the pointer adds a little depth parallax. Each mood brings its own light and weather
 * (scenes.js), and dark mode brings the night; both fade in over a few seconds. Reduced motion gets still frames; without WebGL the
 * photograph is shown as a plain background.
 */

import { sceneFor } from './scenes.js';

const IMAGE_URL = `${import.meta.env.BASE_URL}assets/meadow-lake.jpg`;

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec2 uImgSize;
uniform sampler2D uImg;
uniform float uTime;
uniform float uDay;     // 0 afternoon, 1 golden hour, 2 peach dusk
uniform float uCamera;  // 0 at the hills, 1 down among the flowers
uniform vec2 uPointer;  // -0.5..0.5, eased
uniform float uNight;   // 0 day, 1 moonlight
uniform vec3 uTint;     // the mood's grade and weather, see scenes.js
uniform vec3 uLift;
uniform vec3 uGlow;
uniform float uSat;
uniform float uRays;
uniform float uMist;
uniform float uRain;
uniform float uSparks;
uniform float uPetals;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  float imgAspect = uImgSize.x / uImgSize.y;
  float t = uTime;

  // Cover the screen with the photo, then let the camera push in and tilt down the valley
  float zoom = 1.06 + 0.1 * uCamera;
  vec2 frac = vec2(min(1.0, aspect / imgAspect), min(1.0, imgAspect / aspect)) / zoom;
  float cy = mix(frac.y * 0.5 + 0.02, 1.0 - frac.y * 0.5 - 0.02, uCamera);
  cy = clamp(cy, frac.y * 0.5, 1.0 - frac.y * 0.5);
  vec2 q = vec2(0.5 + (uv.x - 0.5) * frac.x, cy + (0.5 - uv.y) * frac.y); // photo coords, y down

  // Depth from height in the frame: lower in the photo is nearer, so it moves more
  float depth = smoothstep(0.3, 1.0, q.y);
  q += uPointer * vec2(0.014, 0.009) * (0.25 + depth);

  // The near grass and flowers sway in the wind
  float near = smoothstep(0.62, 0.96, q.y);
  q.x += sin(t * 1.15 + q.y * 38.0 + q.x * 7.0) * 0.0024 * near;
  q.y += cos(t * 0.9 + q.x * 21.0) * 0.0011 * near;
  q = clamp(q, vec2(0.001), vec2(0.999));

  vec3 col = texture2D(uImg, q).rgb;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));

  // Sun glints on the lake: bright water flickers like it does in the light
  float water = smoothstep(0.39, 0.43, q.y) * (1.0 - smoothstep(0.68, 0.74, q.y));
  float sparkle = pow(noise(q * vec2(520.0, 1100.0) + vec2(t * 0.9, t * 0.35)), 9.0);
  col += vec3(1.0, 0.97, 0.86) * sparkle * smoothstep(0.5, 0.88, lum) * water * 2.2;
  col *= 1.0 + 0.035 * sin(q.y * 340.0 - t * 1.6) * water * smoothstep(0.25, 0.8, lum);

  // The hour: afternoon as shot, warming to golden hour, then a soft peach dusk
  float golden = smoothstep(0.0, 1.0, uDay);
  float dusk = smoothstep(1.0, 2.0, uDay);
  col = mix(col, col * vec3(1.12, 1.0, 0.78) + vec3(0.05, 0.03, 0.0), golden * 0.85);
  col = mix(col, col * vec3(1.0, 0.82, 0.86) * 0.94 + vec3(0.06, 0.02, 0.07), dusk * 0.85);

  // The mood's grade
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, uSat);
  col = col * uTint + uLift;

  // Dreamy glow: highlights bloom, a haze hangs in the upper air (butter, unless the mood says otherwise)
  col += uGlow * pow(lum, 4.0) * 0.28;
  col = mix(col, uGlow, smoothstep(0.55, 1.0, uv.y) * 0.1);

  // Sunbeams fan out from beyond the top right corner
  if (uRays > 0.01) {
    vec2 d = uv - vec2(0.88, 1.18);
    float beam = noise(vec2(atan(d.x, -d.y) * 9.0 + t * 0.06, t * 0.08));
    col += uGlow * smoothstep(0.4, 0.9, beam) * (1.0 - smoothstep(0.2, 1.35, length(d))) * 0.34 * uRays;
  }

  // Mist drifts across in slow banks
  if (uMist > 0.01) {
    float bank = noise(vec2(uv.x * 2.2 - t * 0.035, uv.y * 5.0)) * 0.6
      + noise(vec2(uv.x * 4.7 - t * 0.06, uv.y * 9.0 + 4.0)) * 0.4;
    col = mix(col, uGlow * 0.92, smoothstep(0.25, 0.85, bank) * 0.42 * uMist);
  }

  // Night: moonlight keeps a little of every colour and cools the rest
  float moon = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, mix(vec3(moon), col, 0.6) * vec3(0.30, 0.37, 0.52) + vec3(0.0, 0.004, 0.018), uNight);

  // Drifting petals and pollen, three depths, carried on a slow diagonal breeze
  vec2 sp = vec2(uv.x * aspect, uv.y);
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float scale = 4.0 + fl * 4.0;
    float speed = 0.05 + fl * 0.035;
    vec2 pp = sp * scale + vec2(-t * speed * 2.0, t * speed * 1.3) + fl * 13.7;
    vec2 cell = floor(pp);
    vec2 f = fract(pp) - 0.5;
    float h = hash(cell);
    if (h < 0.16) {
      // A petal: stays inside its cell (centre within 0.22, size under 0.2)
      vec2 c = (vec2(hash(cell + 1.7), hash(cell + 4.3)) - 0.5) * 0.44;
      c += vec2(sin(t * 0.8 + h * 40.0), cos(t * 0.6 + h * 30.0)) * 0.05;
      float a = t * (0.6 + h * 3.0) + h * 6.28;
      vec2 r = mat2(cos(a), -sin(a), sin(a), cos(a)) * (f - c);
      float size = (0.06 + 0.05 * hash(cell + 9.1)) * (1.0 + fl * 0.15);
      float petal = smoothstep(size, size * 0.45, length(r * vec2(1.0, 2.1)));
      vec3 pc = hash(cell + 2.2) < 0.55 ? vec3(1.0, 0.8, 0.86) : vec3(1.0, 0.97, 0.94);
      pc *= mix(vec3(1.0), vec3(0.5, 0.56, 0.74), uNight);
      col = mix(col, pc, petal * (0.55 + 0.3 * fl / 2.0) * uPetals);
    } else if (h > 0.9) {
      // Pollen: a tiny warm mote with a soft glow
      vec2 c = (vec2(hash(cell + 5.1), hash(cell + 8.4)) - 0.5) * 0.5;
      float d = length(f - c);
      // By night the pollen becomes fireflies, each with its own slow pulse
      float pulse = mix(1.0, 0.4 + 1.2 * pow(0.5 + 0.5 * sin(t * 1.4 + h * 400.0), 2.0), uNight);
      col += mix(vec3(1.0, 0.94, 0.7), uGlow, 0.5) * pulse * (smoothstep(0.035, 0.0, d) * 0.7 + smoothstep(0.14, 0.0, d) * 0.12);
    }
  }

  // Sparks rise, wavering, and burn out before the top
  if (uSparks > 0.01) {
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      vec2 pp = sp * (7.0 + fl * 5.0) + vec2(sin(t * 0.5 + uv.y * 5.0) * 0.3, -t * (0.5 + fl * 0.3)) + fl * 31.1;
      vec2 cell = floor(pp);
      float h = hash(cell);
      if (h > 0.78) {
        vec2 c = (vec2(hash(cell + 3.3), hash(cell + 6.6)) - 0.5) * 0.6;
        float d = length(fract(pp) - 0.5 - c);
        float flicker = 0.6 + 0.4 * sin(t * 6.0 + h * 90.0);
        col += uGlow * (smoothstep(0.06, 0.0, d) + smoothstep(0.19, 0.0, d) * 0.3) * flicker * (1.0 - uv.y * 0.75) * uSparks;
      }
    }
  }

  // Rain: thin slanted streaks, two depths
  if (uRain > 0.01) {
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      vec2 rp = vec2((sp.x - uv.y * 0.1) * (46.0 + fl * 34.0), 0.0);
      float column = floor(rp.x);
      rp.y = uv.y * (2.6 + fl) + t * (2.6 + fl * 0.9) + hash(vec2(column, fl)) * 20.0;
      float drop = step(0.5, hash(vec2(column, floor(rp.y)) + fl * 7.0));
      float along = fract(rp.y);
      float streak = smoothstep(0.16, 0.0, abs(fract(rp.x) - 0.5)) * smoothstep(0.0, 0.08, along) * smoothstep(0.34, 0.1, along);
      col += uGlow * streak * drop * (0.2 - fl * 0.06) * mix(1.0, 0.7, uNight) * uRain;
    }
  }

  // Film grain and a soft, light vignette
  vec2 v = uv - 0.5;
  col *= 1.0 - smoothstep(0.55, 1.1, length(v * vec2(1.0, 0.85))) * 0.18;
  col += (hash(gl_FragCoord.xy + fract(t * 7.0)) - 0.5) * 0.035;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const RENDER_SCALE = 0.75;
const FRAME_MS = 1000 / 30;
// Reduced motion keeps one framing (the lake) rather than a moving camera
const STILL_CAMERA = 0.42;
const STILL_TIME = 24;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

const progress = () => {
  const range = document.documentElement.scrollHeight - window.innerHeight;
  return range > 0 ? Math.min(1, Math.max(0, window.scrollY / range)) : 0;
};

const NUMBERS = ['sat', 'rays', 'mist', 'rain', 'sparks', 'petals', 'wind', 'night'];
const COLOURS = ['tint', 'lift', 'glow'];
const copyScene = (s) => ({ ...s, tint: [...s.tint], lift: [...s.lift], glow: [...s.glow] });

let scene = { ...sceneFor(null), night: 0 };  // where the valley is heading
let sceneChanged = () => {};                  // set once the scenery is running

// A scene from scenes.js plus `night`; the valley eases into it
export function setScene(next) {
  scene = next;
  sceneChanged();
}

let started = false;

// Started once by the React app after it mounts; safe to call again
export function startScenery() {
  if (started) return;
  started = true;
  const canvas = document.createElement('canvas');
  canvas.className = 'scenery';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  document.documentElement.classList.add('has-scenery');

  const fallback = () => canvas.classList.add('is-fallback', 'is-ready');

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return fallback();

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  } catch (err) {
    console.warn('Scenery unavailable, showing the photo plainly:', err);
    return fallback();
  }

  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const u = (name) => gl.getUniformLocation(program, name);
  const uRes = u('uRes'), uImgSize = u('uImgSize'), uTime = u('uTime');
  const uDay = u('uDay'), uCamera = u('uCamera'), uPointer = u('uPointer');
  const uScene = Object.fromEntries([...NUMBERS, ...COLOURS].map((n) => [n, u(`u${n[0].toUpperCase()}${n.slice(1)}`)]));

  const image = new Image();
  image.decoding = 'async';
  image.src = IMAGE_URL;

  const state = { p: progress(), target: progress(), px: 0, py: 0, tx: 0, ty: 0 };
  let shown = copyScene(scene);  // where the valley is now
  let time = STILL_TIME;         // runs faster in a wind, so it is added up rather than read off a clock
  let frame = 0;
  let lastDraw = 0;
  let ready = false;

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * RENDER_SCALE;
    canvas.width = Math.max(1, Math.round(window.innerWidth * scale));
    canvas.height = Math.max(1, Math.round(window.innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    if (!ready) return;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uImgSize, image.naturalWidth, image.naturalHeight);
    gl.uniform1f(uTime, time);
    NUMBERS.forEach((n) => { if (uScene[n]) gl.uniform1f(uScene[n], shown[n]); });
    COLOURS.forEach((n) => gl.uniform3fv(uScene[n], shown[n]));
    gl.uniform1f(uDay, state.p * 2);
    gl.uniform1f(uCamera, reducedMotion ? STILL_CAMERA : state.p);
    gl.uniform2f(uPointer, state.px, state.py);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function loop(now) {
    frame = 0;
    if (now - lastDraw >= FRAME_MS) {
      const dt = Math.min(0.1, (now - lastDraw) / 1000);
      lastDraw = now;
      // Ease toward scroll and pointer so the camera glides rather than jumps
      const k = Math.min(1, dt * 3);
      // Weather and nightfall take a few seconds
      const w = Math.min(1, dt * 1.1);
      NUMBERS.forEach((n) => { shown[n] += (scene[n] - shown[n]) * w; });
      COLOURS.forEach((n) => shown[n].forEach((v, i) => { shown[n][i] = v + (scene[n][i] - v) * w; }));
      time += dt * shown.wind;
      state.p += (state.target - state.p) * k;
      state.px += (state.tx - state.px) * Math.min(1, dt * 2);
      state.py += (state.ty - state.py) * Math.min(1, dt * 2);
      draw();
    }
    if (!document.hidden) frame = requestAnimationFrame(loop);
  }

  // Reduced motion: the new scene is simply there
  sceneChanged = () => {
    if (!reducedMotion) return;
    shown = copyScene(scene);
    draw();
  };

  const wake = () => { if (!frame && !document.hidden && !reducedMotion) frame = requestAnimationFrame(loop); };

  image.onload = () => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    ready = true;
    resize();
    draw();
    canvas.classList.add('is-ready');
    wake();
  };
  image.onerror = fallback;

  window.addEventListener('resize', () => {
    resize();
    if (reducedMotion) draw(); else wake();
  });

  window.addEventListener('scroll', () => {
    state.target = progress();
    if (reducedMotion) {
      state.p = state.target;
      draw();
    }
  }, { passive: true });

  if (!reducedMotion) {
    window.addEventListener('pointermove', (e) => {
      state.tx = e.clientX / window.innerWidth - 0.5;
      state.ty = e.clientY / window.innerHeight - 0.5;
    }, { passive: true });
    document.addEventListener('visibilitychange', wake);
  }
}
