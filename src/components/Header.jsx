import { useEffect, useState } from 'react';
import { ui } from '../state/uiStores.js';
import { useAccount } from '../state/accountStore.js';
import { toggleDark, useIsDark } from '../state/appearance.js';
import { HeadphonesIcon, KeyboardIcon, MenuIcon, MoonIcon, RecordIcon, SearchIcon, SunIcon, UserIcon } from './icons.jsx';

export const SECTIONS = [
  { id: 'hero-turntable', nav: 'Turntable', menu: 'Turntable' },
  { id: 'journey', nav: 'Journey', menu: 'The mood journey' },
  { id: 'collection-section', nav: 'Record wall', menu: 'The record wall' },
  { id: 'history-personality', nav: 'Session', menu: 'The session' },
  { id: 'diary', nav: 'Diary', menu: 'The mood diary' },
  { id: 'afterlight', nav: 'Afterlight', menu: 'Afterlight' }
];

// The nav follows the reader: whichever section's top has passed just under the header
function useActiveSection() {
  const [active, setActive] = useState(SECTIONS[0].id);
  useEffect(() => {
    const onScroll = () => {
      let current = SECTIONS[0].id;
      SECTIONS.forEach(({ id }) => {
        const el = document.getElementById(id);
        if (el && window.scrollY >= el.offsetTop - 120) current = id;
      });
      setActive(current);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return active;
}

export default function Header() {
  const active = useActiveSection();
  const dark = useIsDark();
  const { user, expired, available } = useAccount();

  return (
    <header className="site-header" role="banner">
      <div className="header-inner">
        <a href="#hero-turntable" className="brand-logo" aria-label="Mood Sync Home">
          <div className="brand-symbol" aria-hidden="true">
            <div className="brand-disc"><div className="brand-disc-center" /></div>
          </div>
          <span className="brand-text">Mood <span>Sync</span></span>
        </a>

        <nav className="site-nav" aria-label="Main Navigation">
          <ul className="nav-links">
            {SECTIONS.map(({ id, nav }) => (
              <li key={id}>
                <a href={`#${id}`} className={`nav-link${active === id ? ' active' : ''}`}>{nav}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="header-actions">
          <button type="button" className="btn-icon" id="btnOpenSearch" aria-label="Search music (Press M)" onClick={() => ui.open('search')}>
            <SearchIcon />
          </button>
          <button type="button" className="btn-icon" id="btnDarkMode" aria-label={dark ? 'Switch to light mode (D)' : 'Switch to dark mode (D)'} onClick={toggleDark}>
            {dark ? <SunIcon /> : <MoonIcon />}
          </button>
          <button type="button" className="btn-secondary" id="btnOpenCommandPalette" aria-label="Command Palette (Cmd+K)" onClick={() => ui.open('command')}>
            <span className="kbd-hint" aria-hidden="true">⌘K</span>
          </button>
          <button type="button" className="btn-icon" id="btnFocusMode" aria-label="Start Focus Mode (F)" onClick={() => ui.open('focus')}>
            <HeadphonesIcon />
          </button>
          <button type="button" className="btn-icon" id="btnThemeCustomizer" aria-label="Appearance" onClick={() => ui.open('theme')}>
            <RecordIcon />
          </button>
          <button type="button" className="btn-icon" id="btnShortcutsHelp" aria-label="Keyboard shortcuts (?)" onClick={() => ui.open('shortcuts')}>
            <KeyboardIcon />
          </button>
          {(available || user) && (
            <button type="button" className={`btn-icon${user && !expired ? ' active' : ''}`} id="btnAccount" aria-haspopup="dialog" aria-label={user ? (expired ? 'Log in again' : `Your account, ${user.name}`) : 'Log in or sign up'} onClick={() => ui.open('account')}>
              <UserIcon />
            </button>
          )}
          {/* Phones: the secondary actions and section links collapse into one menu sheet */}
          <button type="button" className="btn-icon header-menu-btn" id="btnOpenMenu" aria-haspopup="dialog" aria-label="Menu" onClick={() => ui.open('menu')}>
            <MenuIcon />
          </button>
        </div>
      </div>
    </header>
  );
}
