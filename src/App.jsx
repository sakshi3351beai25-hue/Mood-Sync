import { useEffect } from 'react';
import { player } from './engine/player.js';
import { announce, dialogs } from './engine/a11y.js';
import { startScenery } from './engine/scenery.js';
import { startPetals } from './engine/petals.js';
import { startCursor } from './engine/cursor.js';
import { startReveal } from './engine/reveal.js';
import { actions } from './state/engineStores.js';
import { queue } from './state/queueStore.js';
import { initAccount } from './state/accountStore.js';
import { initAppearance, toggleDark } from './state/appearance.js';
import { initJourney } from './state/journeyStore.js';
import { initPersistence } from './state/persistence.js';
import { initSession } from './state/sessionStore.js';
import { spotify } from './state/spotifyStore.js';
import { ui } from './state/uiStores.js';
import Header from './components/Header.jsx';
import Hero from './components/Hero.jsx';
import AccountDialog from './components/AccountDialog.jsx';
import Diary from './components/Diary.jsx';
import Journey from './components/Journey.jsx';
import RecapDialog from './components/RecapDialog.jsx';
import RecordWall from './components/RecordWall.jsx';
import { Afterlight, SessionSection } from './components/Session.jsx';
import MiniPlayer from './components/MiniPlayer.jsx';
import Toaster from './components/Toaster.jsx';
import ShareDialog from './components/ShareDialog.jsx';
import { MenuSheet, ShortcutsDialog, ThemeDialog } from './components/SmallDialogs.jsx';
import { CommandPalette, QueueDialog, SearchDialog } from './components/ListDialogs.jsx';
import { AlbumDialog, FocusOverlay, MoodMapDialog } from './components/BigDialogs.jsx';

// Engines and stores start once, whatever React does with effects in development
let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  initSession();
  queue.init();
  player.init();
  initPersistence();
  initJourney();
  initAppearance();
  spotify.init();
  initAccount();
  document.addEventListener('moodsync:trackchange', (e) => {
    announce(`Now on the platter: ${e.detail.track.title} by ${e.detail.track.artist}`);
  });
}

function onGlobalKey(e) {
  // A focused control (slider, dialog, palette) already handled this key
  if (e.defaultPrevented) return;
  // Ignore shortcut triggers while typing
  const target = e.target instanceof Element ? e.target : document.body;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return;

  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!dialogs.isOpen()) ui.open('command');
    return;
  }

  // Single-key shortcuts never shadow browser/OS chords (Cmd+F, Ctrl+L...) or open dialogs
  if (e.metaKey || e.ctrlKey || e.altKey || dialogs.isOpen()) return;

  const onControl = target.closest('button, a[href], summary, [role="button"], [role="slider"], [role="option"]');
  const key = e.key.toLowerCase();

  if (e.key === ' ') {
    // Space activates whichever control has focus; it only means play/pause on the page itself
    if (onControl) return;
    e.preventDefault();
    actions.togglePlay();
  } else if (e.key === 'ArrowRight' && e.shiftKey) {
    // Plain arrows belong to the seek sliders; Shift+arrow changes the record
    e.preventDefault();
    actions.next();
  } else if (e.key === 'ArrowLeft' && e.shiftKey) {
    e.preventDefault();
    actions.prev();
  } else if (key === 'l') {
    actions.toggleLike();
  } else if (key === 'q') {
    // preventDefault keeps the keystroke from landing in the dialog's focused field
    e.preventDefault();
    ui.open('queue');
  } else if (key === 'm') {
    e.preventDefault();
    ui.open('search');
  } else if (key === 'f') {
    e.preventDefault();
    ui.open('focus');
  } else if (key === 'd') {
    toggleDark();
  } else if (e.key === '?') {
    e.preventDefault();
    ui.open('shortcuts');
  }
}

export default function App() {
  useEffect(() => {
    boot();
    // The scenery, petals, cursor light and scroll reveals work on the rendered page
    startScenery();
    startPetals();
    startCursor();
    startReveal();
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  return (
    <>
      <a href="#main-content" className="skip-link">Skip to the turntable</a>
      <Header />
      <main id="main-content" className="app-container" tabIndex={-1}>
        <Hero />
        <Journey />
        <RecordWall />
        <SessionSection />
        <Diary />
        <Afterlight />
      </main>
      <MiniPlayer />

      <QueueDialog />
      <SearchDialog />
      <CommandPalette />
      <FocusOverlay />
      <ShareDialog />
      <RecapDialog />
      <AccountDialog />
      <ThemeDialog />
      <ShortcutsDialog />
      <MenuSheet />
      <MoodMapDialog />
      <AlbumDialog />
      <Toaster />
    </>
  );
}
