/**
 * Mood Sync — The mood card as a picture
 * Draws a 1080 × 1350 PNG of one record: its sleeve, the vinyl with its mood drawn the way the
 * deck draws it (grooves = energy, label dot = valence × energy), and the numbers. Everything
 * happens on a canvas in the browser; nothing is uploaded.
 */

const W = 1080;
const H = 1350;
const MARGIN = 84;
const INK = 'rgb(20, 36, 58)';
const INK_SOFT = 'rgb(36, 52, 74)';
const CREAM = 'rgb(255, 251, 240)';
const SANS = "'Hanken Grotesk', 'Helvetica Neue', Arial, sans-serif";
const SERIF = "'Ibarra Real Nova', Georgia, serif";
const MONO = "'JetBrains Mono', Menlo, monospace";
export const CARD = { W, H, MARGIN, INK, INK_SOFT, CREAM, SANS, SERIF, MONO };

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // without this a Spotify cover would block saving the canvas
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Cover unavailable'));
    img.src = src;
  });
}

// Canvas text doesn't wait for web fonts, so ask for the ones the card uses; system faces stand in offline
export function loadFonts(text) {
  if (!document.fonts) return Promise.resolve();
  const fonts = [`800 76px ${SANS}`, `500 26px ${SANS}`, `italic 500 44px ${SERIF}`, `700 52px ${MONO}`];
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
  return Promise.race([Promise.allSettled(fonts.map((f) => document.fonts.load(f, text))), timeout]);
}

export const moodInk = (mood) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--mood-${mood.toLowerCase()}`).trim() || 'rgb(128, 120, 110)';

export function clip(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  while (chars.length && ctx.measureText(`${chars.join('')}…`).width > width) chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

// At most two lines; whatever doesn't fit ends in an ellipsis
export function twoLines(ctx, text, width) {
  const words = text.split(/\s+/);
  let first = words.shift() || '';
  while (words.length && ctx.measureText(`${first} ${words[0]}`).width <= width) first += ` ${words.shift()}`;
  const lines = [clip(ctx, first, width)];
  if (words.length) lines.push(clip(ctx, words.join(' '), width));
  return lines;
}

export function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function drawVinyl(ctx, track, x, y, r) {
  const color = moodInk(track.mood);
  ctx.save();
  ctx.shadowColor = 'rgba(20, 40, 70, 0.35)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = 'rgb(27, 27, 25)';
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.restore();

  // The plain surface, then the energy band: more and brighter grooves as energy rises
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  for (let g = r * 0.42; g < r * 0.76; g += 7) { circle(ctx, x, y, g); ctx.stroke(); }
  const count = 6 + Math.round((track.energy / 100) * 10);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.55 + (track.energy / 100) * 0.4;
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    circle(ctx, x, y, r * (0.79 + (i / (count - 1)) * 0.18));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // The label is the map: valence across, energy up
  const label = r * 0.33;
  ctx.fillStyle = CREAM;
  circle(ctx, x, y, label);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 36, 58, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - label * 0.8, y); ctx.lineTo(x + label * 0.8, y);
  ctx.moveTo(x, y - label * 0.8); ctx.lineTo(x, y + label * 0.8);
  ctx.stroke();
  ctx.fillStyle = 'rgb(120, 120, 120)';
  circle(ctx, x, y, 6);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  circle(ctx, x + ((track.valence - 50) / 50) * label * 0.67, y - ((track.energy - 50) / 50) * label * 0.67, 12);
  ctx.fill();
  ctx.stroke();
}

export function drawCover(ctx, cover, x, y, size) {
  ctx.save();
  ctx.shadowColor = 'rgba(20, 40, 70, 0.3)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;
  ctx.fillStyle = 'rgb(214, 234, 252)';
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 16);
  ctx.fill();
  ctx.restore();
  if (!cover) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 16);
  ctx.clip();
  // The whole cover, never cropped
  const scale = Math.min(size / cover.width, size / cover.height);
  const w = cover.width * scale;
  const h = cover.height * scale;
  ctx.drawImage(cover, x + (size - w) / 2, y + (size - h) / 2, w, h);
  ctx.restore();
}

function drawMeter(ctx, { label, value, unit, fill }, x, y, width) {
  ctx.fillStyle = INK_SOFT;
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText(label, x, y);
  ctx.fillStyle = INK;
  ctx.font = `700 52px ${MONO}`;
  ctx.fillText(String(value), x, y + 62);
  if (unit) {
    const after = ctx.measureText(String(value)).width + 12;
    ctx.font = `500 24px ${MONO}`;
    ctx.fillText(unit, x + after, y + 62);
  }
  ctx.fillStyle = 'rgba(20, 36, 58, 0.14)';
  ctx.beginPath(); ctx.roundRect(x, y + 88, width, 8, 4); ctx.fill();
  if (fill > 0) {
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.roundRect(x, y + 88, Math.max(8, width * Math.min(1, fill)), 8, 4); ctx.fill();
  }
}

// The paper every card is drawn on, with the name already in the corner
export function createCard() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, W * 0.45, H);
  sky.addColorStop(0, 'rgb(186, 219, 250)');
  sky.addColorStop(0.55, CREAM);
  sky.addColorStop(1, 'rgb(255, 232, 160)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // The name, top left
  ctx.fillStyle = INK;
  ctx.font = `800 42px ${SANS}`;
  ctx.fillText('Mood', MARGIN, 124);
  const brandWidth = ctx.measureText('Mood ').width;
  ctx.font = `italic 500 46px ${SERIF}`;
  ctx.fillText('Sync', MARGIN + brandWidth, 124);
  return { canvas, ctx };
}

export const toPng = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The card couldn’t be drawn.'))), 'image/png');
});

// Only for records with mood data; resolves to a PNG blob
export async function renderMoodCard(track) {
  const [cover] = await Promise.all([
    loadImage(track.artwork).catch(() => null),
    loadFonts(`${track.title}${track.artist}`)
  ]);
  const { canvas, ctx } = createCard();

  ctx.font = `italic 500 52px ${SERIF}`;
  const moodWidth = ctx.measureText(track.mood).width;
  ctx.fillText(track.mood, W - MARGIN - moodWidth, 124);
  ctx.fillStyle = moodInk(track.mood);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  circle(ctx, W - MARGIN - moodWidth - 32, 109, 13);
  ctx.fill();
  ctx.stroke();

  drawVinyl(ctx, track, 726, 478, 270);
  drawCover(ctx, cover, MARGIN, 198, 540);

  ctx.fillStyle = INK;
  ctx.font = `800 76px ${SANS}`;
  const lines = twoLines(ctx, track.title, W - MARGIN * 2);
  let y = lines.length === 1 ? 900 : 866;
  lines.forEach((line) => { ctx.fillText(line, MARGIN, y); y += 82; });
  ctx.fillStyle = INK_SOFT;
  ctx.font = `italic 500 44px ${SERIF}`;
  ctx.fillText(clip(ctx, track.artist, W - MARGIN * 2), MARGIN, y - 14);

  const gap = 48;
  const width = (W - MARGIN * 2 - gap * 2) / 3;
  [
    { label: 'Energy', value: track.energy, fill: track.energy / 100 },
    { label: 'Valence', value: track.valence, fill: track.valence / 100 },
    { label: 'Tempo', value: track.tempo || '—', unit: track.tempo ? 'BPM' : '', fill: track.tempo ? Math.max(0, (track.tempo - 60) / 100) : 0 }
  ].forEach((m, i) => drawMeter(ctx, m, MARGIN + i * (width + gap), 1096, width));

  ctx.fillStyle = INK_SOFT;
  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(track.source === 'spotify' ? 'Audio features from ReccoBeats' : 'From the Mood Sync demo library', MARGIN, 1276);

  return toPng(canvas);
}

export function moodCardName(track) {
  const slug = track.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `mood-sync-${slug || 'record'}.png`;
}
