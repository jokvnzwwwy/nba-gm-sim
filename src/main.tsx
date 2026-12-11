import './ui/pxStyles';
import { render } from 'preact';
import { App } from './ui/App';
import './style.css';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
