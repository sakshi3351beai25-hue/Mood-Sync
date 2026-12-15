import { useState } from 'react';
import { hasMood } from '../engine/library.js';
import { actions, useLibrary } from '../state/engineStores.js';
import { ui } from '../state/uiStores.js';

function Sleeve({ artwork, title, label, onOpen, popup, children }) {
  return (
    <article className="record-sleeve-card">
      <div className="sleeve-visual-wrap">
        <img src={artwork} alt="" className="sleeve-cover-img" />
        <div className="sleeve-sliding-vinyl"><div className="sleeve-vinyl-label" /></div>
      </div>
      <div className="sleeve-card-info">
        <h3 className="sleeve-album-title">
          {/* The title button stretches over the whole sleeve so the card stays one click target */}
          <button type="button" className="btn-row sleeve-card-link" aria-label={label} aria-haspopup={popup ? 'dialog' : undefined} onClick={onOpen}>
            {title}
          </button>
        </h3>
        {children}
      </div>
    </article>
  );
}

export default function RecordWall() {
  const lib = useLibrary();
  const [filter, setFilter] = useState('all');
  const n = lib.albums.length;

  // Demo albums count their tracks; a Spotify album counts only the songs you've liked from it
  const countLabel = (count) => `${count} ${lib.isSpotify ? 'liked song' : 'track'}${count === 1 ? '' : 's'}`;
  const desc = lib.isSpotify
    ? `The ${n === 1 ? 'album' : `${n} albums`} you’ve liked the most songs from. Open a sleeve to play a record or add it to Up next.`
    : `The ${n === 4 ? 'four' : n} albums in the demo library. Open a sleeve to play a record or add it to Up next.`;

  const liked = lib.tracks.filter((t) => t.liked);

  return (
    <section id="collection-section" className="section-container" aria-labelledby="shelfTitle">
      <div className="section-header">
        <div className="section-title-wrap">
          <h2 className="section-title" id="shelfTitle">The record wall</h2>
          <p className="section-desc">{desc}</p>
        </div>
        <div className="shelf-filters">
          {[['all', 'All albums'], ['liked', 'Liked records']].map(([value, label]) => (
            <button key={value} type="button" className={`btn-secondary${filter === value ? ' active' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="collection-grid">
        {filter === 'all' && lib.albums.map((album) => (
          <Sleeve key={album.id} artwork={album.artwork} title={album.title} popup onOpen={() => ui.open('album', { album })}>
            <span className="sleeve-album-artist">{album.artist} • {album.year}</span>
            <span className="sleeve-album-count">{countLabel(album.tracksCount)} • {album.totalDuration}</span>
          </Sleeve>
        ))}

        {filter === 'liked' && liked.length === 0 && (
          <div className="shelf-empty">
            <p className="shelf-empty-title">No liked records yet</p>
            <p className="shelf-empty-body">
              {lib.isSpotify
                ? 'Records you unlike in Mood Sync leave your Spotify Liked Songs too. Press the heart (or L) to like one again.'
                : 'Press the heart beside Play (or L) while a record spins, and it lands here.'}
            </p>
          </div>
        )}

        {filter === 'liked' && liked.map((track) => (
          <Sleeve key={track.id} artwork={track.artwork} title={track.title} label={`Play ${track.title} by ${track.artist}`} onOpen={() => actions.loadTrack(track.id, true)}>
            <span className="sleeve-album-artist">{track.artist}</span>
            <span className="badge-mood sleeve-mood-badge">{hasMood(track) ? track.mood : 'Mood unknown'}</span>
          </Sleeve>
        ))}
      </div>
    </section>
  );
}
