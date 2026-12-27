import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { applyTheme } from './services/theme';
import './index.css';

applyTheme(document);

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
