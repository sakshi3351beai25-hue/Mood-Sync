/**
 * Mood Sync — A weather for every mood
 * What the valley looks like while a record of each mood is on the platter. The photograph never
 * changes; these values grade its colour and bring in light, mist, rain or embers. Brightness is
 * kept close to the original on purpose, so text on the glass stays readable in every scene.
 *
 * tint × colour + lift · sat(uration) · glow: colour of the highlights, rays and sparks
 * rays, mist, rain, sparks, petals: 0–1 amounts
 */

const VALLEY = {
  tint: [1, 1, 1], lift: [0, 0, 0], sat: 1, glow: [1, 0.92, 0.66],
  rays: 0, mist: 0, rain: 0, sparks: 0, petals: 1
};

const MOODS = {
  // Sunbeams and petals at the best hour of the day
  euphoric: { tint: [1.1, 1.03, 0.85], lift: [0.04, 0.02, 0], sat: 1.15, glow: [1, 0.87, 0.48], rays: 1 },
  // Bright, saturated, a brisk wind
  energetic: { tint: [1.1, 0.98, 0.78], lift: [0.03, 0.01, 0], sat: 1.3, glow: [1, 0.78, 0.4], rays: 0.45, sparks: 0.35, petals: 0.8 },
  // A red sunset with embers in the air
  intense: { tint: [1.2, 0.74, 0.64], lift: [0.09, 0.02, 0.04], sat: 1.1, glow: [1, 0.5, 0.3], sparks: 1, petals: 0.2 },
  // Lilac haze
  dreamy: { tint: [1.07, 0.92, 1.1], lift: [0.08, 0.04, 0.1], sat: 0.9, glow: [1, 0.8, 0.94], mist: 0.45 },
  // Blue-grey rain
  melancholic: { tint: [0.84, 0.94, 1.14], lift: [0.04, 0.06, 0.1], sat: 0.45, glow: [0.76, 0.84, 0.96], mist: 0.4, rain: 1, petals: 0.12 },
  // Soft green morning mist
  calm: { tint: [0.96, 1.05, 0.98], lift: [0.04, 0.06, 0.05], sat: 0.85, glow: [0.94, 1, 0.86], mist: 0.8, petals: 0.5 },
  // Clear, cool air and little to distract
  focused: { tint: [0.84, 1, 1.12], lift: [0.01, 0.04, 0.07], sat: 0.8, glow: [0.74, 0.92, 1], mist: 0.15, petals: 0.2 }
};

export const sceneNames = {
  euphoric: 'sunbeams', energetic: 'bright wind', intense: 'red sunset', dreamy: 'lilac haze',
  melancholic: 'soft rain', calm: 'morning mist', focused: 'clear cool air'
};

// The wind follows the record's own energy, so two records of one mood still differ a little
export function sceneFor(track) {
  const mood = track && track.moodKnown !== false ? MOODS[String(track.mood).toLowerCase()] : null;
  if (!mood) return { ...VALLEY, wind: 1 };
  return { ...VALLEY, ...mood, wind: 0.6 + (track.energy / 100) * 0.9 };
}
