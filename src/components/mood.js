/* Mood helpers shared by the record, the readout, the map and the lists */

export const moodSlug = (mood) => String(mood || 'unknown').toLowerCase().replace(/[^a-z]/g, '');
export const moodColor = (mood) => `var(--mood-${moodSlug(mood)})`;

export const scrollBehavior = () =>
  (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

export const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: scrollBehavior() });
