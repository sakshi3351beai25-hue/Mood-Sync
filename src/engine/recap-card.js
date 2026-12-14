/**
 * Mood Sync — The week as a picture
 * The same paper and type as the mood card: the week's archetype, a bar for each day (height is
 * average energy, colour the day's main mood) and the record played most.
 */

import { CARD, circle, clip, createCard, drawCover, loadFonts, loadImage, moodInk, toPng, twoLines } from './mood-card.js';

const { W, MARGIN, INK, INK_SOFT, SANS, SERIF, MONO } = CARD;

const short = (date) => date.toLocaleDateString([], { day: 'numeric', month: 'short' });
export const weekLabel = (week) => `${short(week.monday)} – ${short(week.sunday)}`;

export async function renderRecapCard({ week, title, summary, sample }) {
  const [cover] = await Promise.all([
    loadImage(week.top.track.artwork).catch(() => null),
    loadFonts(`${title}${week.top.track.title}${week.top.track.artist}`)
  ]);
  const { canvas, ctx } = createCard();

  ctx.fillStyle = INK;
  ctx.font = `500 30px ${SANS}`;
  const range = weekLabel(week);
  ctx.fillText(range, W - MARGIN - ctx.measureText(range).width, 122);

  ctx.font = `500 32px ${SANS}`;
  ctx.fillStyle = INK_SOFT;
  ctx.fillText(sample ? 'A sample week sounded like' : 'My week sounded like', MARGIN, 226);
  ctx.fillStyle = INK;
  ctx.font = `800 84px ${SANS}`;
  let y = 320;
  twoLines(ctx, title, W - MARGIN * 2).forEach((line) => { ctx.fillText(line, MARGIN, y); y += 88; });
  ctx.fillStyle = INK_SOFT;
  ctx.font = `italic 500 38px ${SERIF}`;
  twoLines(ctx, summary, W - MARGIN * 2).forEach((line) => { ctx.fillText(line, MARGIN, y - 18); y += 46; });

  // A bar for each day
  const floor = 880;
  const tall = 250;
  const slot = (W - MARGIN * 2) / 7;
  ctx.fillStyle = 'rgba(20, 36, 58, 0.2)';
  ctx.fillRect(MARGIN, floor, W - MARGIN * 2, 2);
  week.days.forEach((day, i) => {
    const x = MARGIN + slot * i;
    const centre = x + slot / 2;
    if (day.energy !== null) {
      const h = Math.max(14, (day.energy / 100) * tall);
      ctx.fillStyle = moodInk(day.mood);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x + 18, floor - h, slot - 36, h, [12, 12, 0, 0]);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `700 28px ${MONO}`;
      const value = String(day.energy);
      ctx.fillText(value, centre - ctx.measureText(value).width / 2, floor - h - 14);
    }
    ctx.fillStyle = INK_SOFT;
    ctx.font = `500 26px ${SANS}`;
    const name = day.date.toLocaleDateString([], { weekday: 'short' });
    ctx.fillText(name, centre - ctx.measureText(name).width / 2, floor + 42);
  });

  // The record played most, and the week's main mood
  const top = 984;
  drawCover(ctx, cover, MARGIN, top, 190);
  const textX = MARGIN + 190 + 36;
  const room = 400;
  ctx.fillStyle = INK_SOFT;
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText(week.top.n > 1 ? `Most played, ${week.top.n} times` : 'On the platter', textX, top + 44);
  ctx.fillStyle = INK;
  ctx.font = `800 40px ${SANS}`;
  ctx.fillText(clip(ctx, week.top.track.title, room), textX, top + 98);
  ctx.fillStyle = INK_SOFT;
  ctx.font = `italic 500 34px ${SERIF}`;
  ctx.fillText(clip(ctx, week.top.track.artist, room), textX, top + 144);

  const right = W - MARGIN - 220;
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText('Mostly', right, top + 44);
  ctx.fillStyle = moodInk(week.mood);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  circle(ctx, right + 12, top + 86, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `italic 500 42px ${SERIF}`;
  ctx.fillText(week.mood, right + 34, top + 99);
  ctx.fillStyle = INK_SOFT;
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText(`${week.count} plays, ${week.daysListened} day${week.daysListened === 1 ? '' : 's'}`, right, top + 144);

  ctx.font = `500 24px ${SANS}`;
  ctx.fillText(sample ? 'Sample data, made up to show the recap' : 'Bars show each day’s average energy', MARGIN, 1276);
  return toPng(canvas);
}
