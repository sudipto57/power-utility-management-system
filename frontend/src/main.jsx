import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App';
import AuthProvider from './context/AuthProvider';
import ToastProvider from './context/ToastProvider';
import ThemeProvider from './context/ThemeProvider';

// Speed: switch on the fonts that index.html started downloading (preload), without blocking the first paint
document.querySelectorAll('link[rel="preload"][as="style"]').forEach((preload) => {
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = preload.href;
  document.head.appendChild(sheet);
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>
);
