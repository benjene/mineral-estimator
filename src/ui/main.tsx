import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Game from './Game';
import Debug from './Debug';
import './styles.css';

// Hidden developer view: /debug or ?debug
const isDebug = /\/debug\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('debug');

createRoot(document.getElementById('root')!).render(<StrictMode>{isDebug ? <Debug /> : <Game />}</StrictMode>);
