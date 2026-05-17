import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.onerror = function(msg, url, lineNo, columnNo, error) {
  console.error("Global Error Caught:", { msg, url, lineNo, columnNo, error });
  const root = document.getElementById('root');
  if (root) {
    root.innerHTML = `<div style="padding: 20px; color: red; font-family: sans-serif;">
      <h2>Something went wrong</h2>
      <pre style="white-space: pre-wrap;">${msg}</pre>
      <p>Please check your environment variables and console logs.</p>
    </div>`;
  }
  return false;
};

createRoot(document.getElementById('root')!).render(
  <App />
);
console.log("SafeBite App Mounted");
