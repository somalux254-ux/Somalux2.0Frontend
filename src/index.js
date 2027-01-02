// index.js
import React, { useLayoutEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { lazy, Suspense } from 'react';
import { SomaLux } from './SomaLux';
import { initializeTheme } from './theme';

import { handleSubscriptionBack } from './Somalux/Subscriptions/backNavigation';
import { runBackAction } from './Somalux/Services/backNavigation';
import './theme.css';

const SpeedTracker = lazy(() => import('./SpeedTracker'));

const root = ReactDOM.createRoot(document.getElementById('root'));
initializeTheme();

const AppEntry = () => {
  useLayoutEffect(() => {
     document.documentElement.classList.toggle('web-platform', !Capacitor.isNativePlatform());

    const initializeOptionalServices = () => {
      import('./ota').then(({ initializeOtaUpdates }) => initializeOtaUpdates()).catch(() => {});
      import('./auth/AuthModal').then(({ prewarmGoogleSignIn }) => prewarmGoogleSignIn()).catch(() => {});
      import('./auth/oauthHandler').then(async ({ captureOAuthTokensFromUrl, handleOAuthCallback }) => {
        captureOAuthTokensFromUrl();
        const { supabase } = await import('./Somalux/Books/supabaseClient');
        await handleOAuthCallback(supabase);
      }).catch(() => {});
      if ('serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
        import('./utils/serviceWorkerManager').then(({ registerServiceWorker }) =>
          registerServiceWorker().catch(() => {})
        ).catch(() => {});
      }
    };

    const idleCallback = window.requestIdleCallback;
    if (idleCallback) idleCallback(initializeOptionalServices, { timeout: 1500 });
    else window.setTimeout(initializeOptionalServices, 0);

    if (!Capacitor.isNativePlatform()) return undefined;

    const backButtonListener = App.addListener('backButton', async ({ canGoBack }) => {
      if (handleSubscriptionBack()) return;

      if (await runBackAction()) return;

      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        App.exitApp();
      }
    });

    return () => {
      backButtonListener.then((listener) => listener.remove());
    };
  }, []);

  return window.location.pathname === '/speed'
    ? <Suspense fallback={null}><SpeedTracker /></Suspense>
    : <SomaLux />;
};

root.render(<AppEntry />);
