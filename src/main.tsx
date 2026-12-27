import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registriereFmplaysApp } from './pwa/fmplaysApp.ts';

const EuropaPage = lazy(() => import('./europa/EuropaPage.tsx'));

const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const isEuropaRoute = pathname === '/europa' || pathname.startsWith('/europa/');

createRoot(document.getElementById('root')!).render(
  isEuropaRoute ? (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#08101c] font-mono text-xs font-bold text-sky-200">
          Europa-Krone lädt …
        </div>
      }
    >
      <EuropaPage />
    </Suspense>
  ) : (
    <App />
  ),
);
registriereFmplaysApp();
