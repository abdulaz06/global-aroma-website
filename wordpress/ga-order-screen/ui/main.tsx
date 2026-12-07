/** @jsxImportSource preact */
import { render } from 'preact';
import App from './App';
import { readConfig } from './api';

const root = document.getElementById('ga-order-screen-root');
if (root) {
  try {
    const cfg = readConfig();
    root.textContent = '';
    render(<App cfg={cfg} />, root);
  } catch (e) {
    root.textContent = e instanceof Error ? e.message : 'The order screen could not start.';
  }
}
