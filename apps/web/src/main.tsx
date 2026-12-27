// First: the order of the stylesheets is fixed there, before any screen's own import of its sheet.
import './styles';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { watchOwnSwipe } from './her-phone/transition';
import { UpdateNotice } from './pwa/UpdateNotice';
import { captureInstallPrompt } from './pwa/install';
import { registerServiceWorker } from './pwa/serviceWorker';
import { startAppearance } from './shell/appearance';
import { startMediaBlur } from './shell/media-blur';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element in index.html');
}
startAppearance();
startMediaBlur();
captureInstallPrompt();
watchOwnSwipe();
registerServiceWorker();
createRoot(root).render(
  <StrictMode>
    <App />
    <UpdateNotice />
  </StrictMode>,
);
