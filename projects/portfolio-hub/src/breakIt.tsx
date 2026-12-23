import React from 'react';
import ReactDOM from 'react-dom/client';
import { BreakItPage } from './components/BreakItPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import './breakIt.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BreakItPage />
    </ErrorBoundary>
  </React.StrictMode>
);
