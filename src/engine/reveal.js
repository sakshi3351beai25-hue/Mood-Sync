/**
 * Mood Sync — Scroll reveals
 * Glass sheets rise into focus as they reach the viewport, the way chapters surface in Kage.
 * Content is only hidden once this script is running and motion is allowed, so the page reads
 * fully without JavaScript or with reduced motion.
 */

const TARGETS = '.hero-window, .section-container:not(.turntable-hero)';

let started = false;

// Started once by the React app after it mounts; safe to call again
export function startReveal() {
  if (started) return;
  started = true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const targets = document.querySelectorAll(TARGETS);
  targets.forEach((el) => el.setAttribute('data-reveal', ''));
  document.documentElement.classList.add('can-reveal');

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });

  targets.forEach((el) => observer.observe(el));

  // Following a link or a command to a chapter shows it at once rather than waiting to rise
  window.addEventListener('hashchange', () => {
    const el = document.querySelector(location.hash);
    if (el?.hasAttribute('data-reveal')) el.classList.add('is-in');
  });
}
