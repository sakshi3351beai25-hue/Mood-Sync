import { createRoot } from 'react-dom/client';
import './styles/style.css';
import './styles/components.css';
import './styles/responsive.css';
import './styles/react.css';
import './styles/dark.css';
import { storageManager } from './engine/storage.js';
import { refreshPlayer } from './state/engineStores.js';
import App from './App.jsx';

// Liked records come back from the last visit before anything renders
storageManager.restoreLikedTracks();
refreshPlayer();

// No StrictMode: the engines (audio, WebGL, Spotify) are singletons that start exactly once
createRoot(document.getElementById('root')).render(<App />);
