import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ConfirmProvider } from './components/ConfirmDialog';
import './styles.css';
import './settings-controls.css';
import './print.css';
import './datetime.css';
import './visual-polish.css';
import { startVisualPolish } from './visualPolish';

startVisualPolish();
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfirmProvider>
      <App />
    </ConfirmProvider>
  </React.StrictMode>
);
