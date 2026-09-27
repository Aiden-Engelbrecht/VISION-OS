import { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import SplashScreen from './features/splash/SplashScreen';
import AuthScreen from './features/auth/AuthScreen';
import { BusinessArea } from './features/business/BusinessArea';
import './styles/app.css';

/* How long to keep AuthScreen mounted after a successful sign-in
   so the nerve-diagram ignition sequence can finish. */
const REVEAL_HOLD_MS = 1700;

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const [splashDone, setSplashDone] = useState(
    () => sessionStorage.getItem('vision.splash.shown') === '1',
  );

  /* Reveal gate — when a user signs in via the login form, keep
     AuthScreen mounted for REVEAL_HOLD_MS so its ignition animation
     can finish playing before the workspace mounts. */
  const [holdingForReveal, setHoldingForReveal] = useState(false);

  function finishSplash() {
    sessionStorage.setItem('vision.splash.shown', '1');
    setSplashDone(true);
  }

  function beginReveal() {
    setHoldingForReveal(true);
  }

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        setInitializing(false);
      },
    );

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  /* Clear the reveal hold after the animation window. */
  useEffect(() => {
    if (!holdingForReveal) return;

    const t = window.setTimeout(() => {
      setHoldingForReveal(false);
    }, REVEAL_HOLD_MS);

    return () => window.clearTimeout(t);
  }, [holdingForReveal]);

  async function signOut() {
    setSigningOut(true);
    setLogoutError('');

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : 'Could not sign out.',
      );
    } finally {
      setSigningOut(false);
    }
  }

  const showAuthScreen = !session || holdingForReveal;

  return (
    <BrowserRouter>
      {!splashDone && <SplashScreen onDone={finishSplash} />}

      {logoutError && (
        <p
          role="alert"
          style={{
            position: 'fixed',
            bottom: 16,
            left: 16,
            right: 16,
            padding: '12px 16px',
            borderRadius: 6,
            background: '#FEF2F2',
            color: '#B91C1C',
            fontSize: 13,
            zIndex: 9999,
          }}
        >
          {logoutError}
        </p>
      )}

      <Routes>
        <Route
          path="/auth/callback"
          element={<Navigate to="/" replace />}
        />

        <Route
          path="*"
          element={
            initializing ? (
              <LoadingScreen />
            ) : showAuthScreen ? (
              <AuthScreen onSignedIn={beginReveal} />
            ) : (
              <BusinessArea
                key={session!.user.id}
                accessToken={session!.access_token}
                onSignOut={signingOut ? () => {} : signOut}
              />
            )
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

function LoadingScreen() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: '#0A0611',
        color: '#A78BFA',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: 13,
        letterSpacing: '0.24em',
        textTransform: 'uppercase',
      }}
    >
      Loading VISION-OS…
    </div>
  );
}