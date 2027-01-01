import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './kit/react/kit';
import './app.css';
import { App } from './app/App';
import { startLook } from './app/look';
import { showLoginScreen } from './components/LoginScreen';
import { onLoginNeeded } from './storage/login';
import { startAutosave } from './storage/session';
import { startSettings } from './storage/settings';

startLook();
onLoginNeeded(showLoginScreen);
startAutosave();
void startSettings();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
