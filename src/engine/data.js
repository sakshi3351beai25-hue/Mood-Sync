/**
 * Mood Sync — Dataset & Music Library
 * 12+ Meticulously crafted tracks, albums, and artist profiles.
 * Includes SVG data URIs for album covers, printed as summer sleeves on cream board.
 */

// Sleeves for a summer afternoon: printed on warm cream board in sky, butter, rose and sage inks.
// Call sites still name the original pale colours; INK maps each one to its summer ink.
const INK = {
  'rgb(215, 206, 147)': 'rgb(245, 190, 60)',   // golden → butter gold
  'rgb(216, 164, 143)': 'rgb(236, 128, 112)',  // rose → coral rose
  'rgb(163, 163, 128)': 'rgb(122, 168, 104)',  // olive → meadow sage
  'rgb(187, 135, 136)': 'rgb(84, 150, 222)',   // mauve → clear sky
  'rgb(239, 235, 224)': 'rgb(255, 255, 255)',  // cream → white
  'rgb(44, 44, 38)': 'rgb(20, 36, 58)'         // ink → ink
};
const BOARD = 'rgb(255, 248, 230)';
const SMOKE = 'rgb(20, 36, 58)';

function createCoverSvg(title, artist, primaryColor, secondaryColor, patternType = 'circle') {
  const a = INK[primaryColor] || primaryColor;
  const b = INK[secondaryColor] || secondaryColor;
  let pattern = '';
  if (patternType === 'circle') {
    pattern = `<circle cx="200" cy="170" r="130" fill="${a}" opacity="0.28"/>
               <circle cx="200" cy="170" r="76" fill="${b}" opacity="0.75"/>
               <circle cx="200" cy="170" r="22" fill="${BOARD}"/>`;
  } else if (patternType === 'waves') {
    pattern = `<path d="M0,110 Q100,60 200,110 T400,110 L400,400 L0,400 Z" fill="${a}" opacity="0.3"/>
               <path d="M0,200 Q100,150 200,200 T400,200 L400,400 L0,400 Z" fill="${b}" opacity="0.6"/>`;
  } else if (patternType === 'leaves') {
    pattern = `<path d="M120,60 Q200,180 280,60 Q200,300 120,60 Z" fill="${a}" opacity="0.6"/>
               <circle cx="200" cy="180" r="46" fill="${b}" opacity="0.8"/>`;
  } else {
    pattern = `<rect x="70" y="50" width="260" height="240" rx="6" fill="${a}" opacity="0.22"/>
               <circle cx="200" cy="170" r="84" fill="${b}" opacity="0.65"/>`;
  }

  // Text sits on a band of board so it reads over any pattern; images can't load web fonts, so system faces stand in
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
    <rect width="400" height="400" fill="${BOARD}"/>
    ${pattern}
    <rect y="300" width="400" height="100" fill="${BOARD}" opacity="0.94"/>
    <text x="30" y="345" font-family="'Hanken Grotesk', 'Helvetica Neue', sans-serif" font-size="25" font-weight="800" letter-spacing="-0.6" fill="${SMOKE}">${title}</text>
    <text x="30" y="372" font-family="Georgia, 'Times New Roman', serif" font-size="15" font-style="italic" fill="rgb(58, 76, 99)">${artist}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const TRACKS = [
  {
    id: 1,
    title: "Solitude in Bloom",
    artist: "Aura Veil",
    album: "Botanical Reverie",
    year: 2024,
    duration: 225, // 3:45
    energy: 52,
    valence: 74,
    tempo: 104,
    mood: "Dreamy",
    description: "Gentle harmonic warmth with a reflective, nostalgic aura.",
    artwork: createCoverSvg("Solitude in Bloom", "Aura Veil", "rgb(215, 206, 147)", "rgb(216, 164, 143)", "leaves"),
    liked: false,
    scale: [261.63, 329.63, 392.00, 523.25], // C Major chord tones for Web Audio synth
    accentColor: "rgb(216, 164, 143)"
  },
  {
    id: 2,
    title: "Morning Golden Hour",
    artist: "Komorebi Trio",
    album: "Sunlight on Cedar",
    year: 2023,
    duration: 198, // 3:18
    energy: 82,
    valence: 88,
    tempo: 122,
    mood: "Euphoric",
    description: "Radiant, uplifting acoustic rhythms full of sunlight and optimism.",
    artwork: createCoverSvg("Morning Golden Hour", "Komorebi Trio", "rgb(215, 206, 147)", "rgb(163, 163, 128)", "circle"),
    liked: false,
    scale: [293.66, 369.99, 440.00, 587.33], // D Major
    accentColor: "rgb(215, 206, 147)"
  },
  {
    id: 3,
    title: "Midnight Petrichor",
    artist: "Elowen Dusk",
    album: "Echoes in the Rain",
    year: 2024,
    duration: 254, // 4:14
    energy: 38,
    valence: 32,
    tempo: 84,
    mood: "Melancholic",
    description: "Deep, evocative minor chords layered with delicate atmospheric rain.",
    artwork: createCoverSvg("Midnight Petrichor", "Elowen Dusk", "rgb(163, 163, 128)", "rgb(187, 135, 136)", "waves"),
    liked: false,
    scale: [220.00, 261.63, 329.63, 440.00], // A Minor
    accentColor: "rgb(187, 135, 136)"
  },
  {
    id: 4,
    title: "Terracotta Dawn",
    artist: "Aura Veil",
    album: "Botanical Reverie",
    year: 2024,
    duration: 210, // 3:30
    energy: 34,
    valence: 68,
    tempo: 86,
    mood: "Calm",
    description: "Warm analog synthesizer textures balanced with organic woodwinds.",
    artwork: createCoverSvg("Terracotta Dawn", "Aura Veil", "rgb(216, 164, 143)", "rgb(215, 206, 147)", "circle"),
    liked: false,
    scale: [261.63, 329.63, 392.00, 493.88], // C Maj7
    accentColor: "rgb(216, 164, 143)"
  },
  {
    id: 5,
    title: "Kinetic Geometry",
    artist: "Soma Fields",
    album: "Analog Modular Series",
    year: 2023,
    duration: 185, // 3:05
    energy: 91,
    valence: 58,
    tempo: 128,
    mood: "Energetic",
    description: "Pulsing polyrhythms with driving basslines and modular resonance.",
    artwork: createCoverSvg("Kinetic Geometry", "Soma Fields", "rgb(163, 163, 128)", "rgb(215, 206, 147)", "rect"),
    liked: false,
    scale: [196.00, 246.94, 293.66, 392.00], // G Major
    accentColor: "rgb(163, 163, 128)"
  },
  {
    id: 6,
    title: "Velvet Horizons",
    artist: "Elowen Dusk",
    album: "Echoes in the Rain",
    year: 2024,
    duration: 242, // 4:02
    energy: 44,
    valence: 56,
    tempo: 92,
    mood: "Focused",
    description: "Meditative lo-fi Rhodes piano with steady analog tape hiss.",
    artwork: createCoverSvg("Velvet Horizons", "Elowen Dusk", "rgb(216, 164, 143)", "rgb(187, 135, 136)", "leaves"),
    liked: false,
    scale: [261.63, 311.13, 392.00, 466.16], // C Minor7
    accentColor: "rgb(216, 164, 143)"
  },
  {
    id: 7,
    title: "Alpine Meadow Mist",
    artist: "Komorebi Trio",
    album: "Sunlight on Cedar",
    year: 2023,
    duration: 268, // 4:28
    energy: 28,
    valence: 82,
    tempo: 78,
    mood: "Calm",
    description: "Serene acoustic harp and acoustic guitar drifting like mountain fog.",
    artwork: createCoverSvg("Alpine Meadow Mist", "Komorebi Trio", "rgb(163, 163, 128)", "rgb(239, 235, 224)", "waves"),
    liked: false,
    scale: [329.63, 392.00, 493.88, 587.33], // E Minor
    accentColor: "rgb(163, 163, 128)"
  },
  {
    id: 8,
    title: "Shadows of Kyoto",
    artist: "Soma Fields",
    album: "Analog Modular Series",
    year: 2023,
    duration: 215, // 3:35
    energy: 88,
    valence: 34,
    tempo: 130,
    mood: "Intense",
    description: "Dark ambient synths collided with fast breakbeat velocity.",
    artwork: createCoverSvg("Shadows of Kyoto", "Soma Fields", "rgb(187, 135, 136)", "rgb(44, 44, 38)", "rect"),
    liked: false,
    scale: [174.61, 220.00, 261.63, 349.23], // F Major
    accentColor: "rgb(187, 135, 136)"
  },
  {
    id: 9,
    title: "Pastoral Nocturne",
    artist: "Aura Veil",
    album: "Botanical Reverie",
    year: 2024,
    duration: 236, // 3:56
    energy: 48,
    valence: 70,
    tempo: 96,
    mood: "Dreamy",
    description: "Late evening cello tones wrapped in soft golden clover ambience.",
    artwork: createCoverSvg("Pastoral Nocturne", "Aura Veil", "rgb(215, 206, 147)", "rgb(187, 135, 136)", "leaves"),
    liked: false,
    scale: [261.63, 329.63, 392.00, 523.25],
    accentColor: "rgb(215, 206, 147)"
  },
  {
    id: 10,
    title: "Solar Radiance",
    artist: "Komorebi Trio",
    album: "Sunlight on Cedar",
    year: 2023,
    duration: 190, // 3:10
    energy: 94,
    valence: 92,
    tempo: 126,
    mood: "Euphoric",
    description: "Joyful celebratory percussion and shimmering analog brass tones.",
    artwork: createCoverSvg("Solar Radiance", "Komorebi Trio", "rgb(215, 206, 147)", "rgb(216, 164, 143)", "circle"),
    liked: false,
    scale: [293.66, 369.99, 440.00, 587.33],
    accentColor: "rgb(215, 206, 147)"
  },
  {
    id: 11,
    title: "Cerebral Flow",
    artist: "Soma Fields",
    album: "Analog Modular Series",
    year: 2023,
    duration: 310, // 5:10
    energy: 56,
    valence: 50,
    tempo: 100,
    mood: "Focused",
    description: "Binaural rhythmic pulses crafted for deep cognitive concentration.",
    artwork: createCoverSvg("Cerebral Flow", "Soma Fields", "rgb(163, 163, 128)", "rgb(216, 164, 143)", "rect"),
    liked: false,
    scale: [220.00, 261.63, 329.63, 392.00],
    accentColor: "rgb(163, 163, 128)"
  },
  {
    id: 12,
    title: "Autumnal Lament",
    artist: "Elowen Dusk",
    album: "Echoes in the Rain",
    year: 2024,
    duration: 248, // 4:08
    energy: 32,
    valence: 24,
    tempo: 76,
    mood: "Melancholic",
    description: "Somber upright piano chords over decaying vintage vinyl crackle.",
    artwork: createCoverSvg("Autumnal Lament", "Elowen Dusk", "rgb(187, 135, 136)", "rgb(163, 163, 128)", "waves"),
    liked: false,
    scale: [196.00, 233.08, 293.66, 392.00],
    accentColor: "rgb(187, 135, 136)"
  }
];

export const ALBUMS = [
  {
    id: "botanical-reverie",
    title: "Botanical Reverie",
    artist: "Aura Veil",
    year: 2024,
    tracksCount: 3,
    totalDuration: "11:11",
    artwork: createCoverSvg("Botanical Reverie", "Aura Veil", "rgb(215, 206, 147)", "rgb(216, 164, 143)", "leaves"),
    description: "An organic exploration of ambient chamber music recorded in a greenhouse."
  },
  {
    id: "sunlight-on-cedar",
    title: "Sunlight on Cedar",
    artist: "Komorebi Trio",
    year: 2023,
    tracksCount: 3,
    totalDuration: "10:56",
    artwork: createCoverSvg("Sunlight on Cedar", "Komorebi Trio", "rgb(215, 206, 147)", "rgb(163, 163, 128)", "circle"),
    description: "Acoustic folk-jazz recorded live in the ancient cedar forests of Nagano."
  },
  {
    id: "echoes-in-the-rain",
    title: "Echoes in the Rain",
    artist: "Elowen Dusk",
    year: 2024,
    tracksCount: 3,
    totalDuration: "12:24",
    artwork: createCoverSvg("Echoes in the Rain", "Elowen Dusk", "rgb(163, 163, 128)", "rgb(187, 135, 136)", "waves"),
    description: "Intimate late-night piano ballads accompanied by analog tape processing."
  },
  {
    id: "analog-modular-series",
    title: "Analog Modular Series",
    artist: "Soma Fields",
    year: 2023,
    tracksCount: 3,
    totalDuration: "11:50",
    artwork: createCoverSvg("Analog Modular Series", "Soma Fields", "rgb(163, 163, 128)", "rgb(215, 206, 147)", "rect"),
    description: "Precision analog synthesis blending rhythmic cadence and mood architecture."
  }
];

export const ARTISTS = [
  {
    id: "aura-veil",
    name: "Aura Veil",
    genre: "Ambient Chamber & Neoclassical",
    bio: "Aura Veil combines acoustic woodwinds, bowed strings, and warm tape delay to craft botanical soundscapes that breathe with natural cadence.",
    avatar: createCoverSvg("Aura Veil", "Profile", "rgb(216, 164, 143)", "rgb(215, 206, 147)", "leaves"),
    dominantMood: "Dreamy",
    topTrackId: 1
  },
  {
    id: "komorebi-trio",
    name: "Komorebi Trio",
    genre: "Acoustic Jazz & World",
    bio: "Formed in Kyoto, Komorebi Trio translates the visual phenomenon of sunlight filtering through trees into soaring, melodic acoustic arrangements.",
    avatar: createCoverSvg("Komorebi Trio", "Profile", "rgb(215, 206, 147)", "rgb(163, 163, 128)", "circle"),
    dominantMood: "Euphoric",
    topTrackId: 2
  },
  {
    id: "elowen-dusk",
    name: "Elowen Dusk",
    genre: "Intimate Solo Piano & Tape Loops",
    bio: "Recording exclusively in the quiet hours after midnight, Elowen Dusk captures the evocative space between memory, silence, and melodic resolution.",
    avatar: createCoverSvg("Elowen Dusk", "Profile", "rgb(187, 135, 136)", "rgb(163, 163, 128)", "waves"),
    dominantMood: "Melancholic",
    topTrackId: 3
  },
  {
    id: "soma-fields",
    name: "Soma Fields",
    genre: "Modular Ambient & Polyrhythm",
    bio: "Soma Fields designs rhythmic architectures using custom vintage patch bays, creating meditative yet kinetic sound environments for focused listening.",
    avatar: createCoverSvg("Soma Fields", "Profile", "rgb(163, 163, 128)", "rgb(215, 206, 147)", "rect"),
    dominantMood: "Focused",
    topTrackId: 5
  }
];
