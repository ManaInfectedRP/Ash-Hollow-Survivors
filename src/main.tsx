import { createRoot } from 'react-dom/client';
import App from './App';
import { sfx } from './game/systems/Sfx';
import './index.css';

// Audio may only start after a user gesture.
const unlock = () => sfx.resume();
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
// no pinch / double-tap zoom on phones
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

// No StrictMode: it double-mounts effects, which would boot Phaser twice in dev.
createRoot(document.getElementById('root')!).render(<App />);
