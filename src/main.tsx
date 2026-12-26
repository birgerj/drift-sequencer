import './ui/styles.css';
import { VISUALS_HASH } from './visuals/protocol';

// Leftovers of removed features: the AI ensemble's Claude API key and the theme choice.
try {
  localStorage.removeItem('drift.claudeApiKey');
  localStorage.removeItem('drift.theme');
} catch {
  /* storage blocked */
}

const root = document.getElementById('app');
if (root && location.hash === VISUALS_HASH) {
  // The visuals window: no MIDI, no store, just drawing.
  void import('./visuals/VisualsApp').then(({ startVisuals }) => startVisuals(root));
} else if (root) {
  void Promise.all([import('preact'), import('./ui/App'), import('./ui/pwa'), import('./ui/store')]).then(
    ([{ render }, { App }, { pwa }, { store }]) => {
      pwa.init();
      render(<App />, root);
      void store.init();
    },
  );
}
