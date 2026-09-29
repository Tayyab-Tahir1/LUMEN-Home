import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './app/brand/fonts';
import './index.css';
import { AppRouter } from './app/router';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <AppRouter />
    </StrictMode>,
  );
}
