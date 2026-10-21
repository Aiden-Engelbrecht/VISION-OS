import type {
  Session,
} from '@supabase/supabase-js';

import {
  useEffect,
  useState,
} from 'react';

import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';

import AcceptInvitationPage from
  './features/auth/AcceptInvitationPage';

import AuthScreen from
  './features/auth/AuthScreen';

import { BusinessArea } from
  './features/business/BusinessArea';

import SplashScreen from
  './features/splash/SplashScreen';

import { supabase } from
  './lib/supabase';

import './styles/app.css';

const REVEAL_HOLD_MS = 1700;

export default function App() {
  const [session, setSession] =
    useState<Session | null>(null);

  const [
    initializing,
    setInitializing,
  ] = useState(true);

  const [
    logoutError,
    setLogoutError,
  ] = useState('');

  const [
    passwordRecoveryActive,
    setPasswordRecoveryActive,
  ] = useState(false);

  const [
    passwordRecoveryComplete,
    setPasswordRecoveryComplete,
  ] = useState(false);

  const [
    splashDone,
    setSplashDone,
  ] = useState(
    () =>
      sessionStorage.getItem(
        'vision.splash.shown',
      ) === '1',
  );

  const [
    holdingForReveal,
    setHoldingForReveal,
  ] = useState(false);

  function finishSplash() {
    sessionStorage.setItem(
      'vision.splash.shown',
      '1',
    );

    setSplashDone(true);
  }

  function beginReveal() {
    setHoldingForReveal(true);
  }

  function cancelReveal() {
    setHoldingForReveal(false);
  }

  useEffect(() => {
    const { data } =
      supabase.auth.onAuthStateChange(
        (event, nextSession) => {
          setSession(nextSession);

          if (
            event === 'PASSWORD_RECOVERY'
          ) {
            setPasswordRecoveryActive(
              true,
            );

            setPasswordRecoveryComplete(
              false,
            );
          }

          if (event === 'SIGNED_OUT') {
            setHoldingForReveal(false);
          }

          setInitializing(false);
        },
      );

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!holdingForReveal) {
      return;
    }

    const timer = window.setTimeout(
      () => {
        setHoldingForReveal(false);
      },
      REVEAL_HOLD_MS,
    );

    return () => {
      window.clearTimeout(timer);
    };
  }, [holdingForReveal]);

  async function signOut() {
    setLogoutError('');

    try {
      const { error } =
        await supabase.auth.signOut();

      if (error) {
        throw error;
      }
    } catch (caughtError) {
      setLogoutError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Could not sign out.',
      );
    }
  }

  function finishPasswordRecovery() {
    setPasswordRecoveryActive(false);
    setPasswordRecoveryComplete(true);
  }

  const showAuthScreen =
    !session ||
    holdingForReveal ||
    passwordRecoveryActive;

  return (
    <BrowserRouter>
      {!splashDone ? (
        <SplashScreen
          onDone={finishSplash}
        />
      ) : null}

      {logoutError ? (
        <p
          role="alert"
          style={{
            position: 'fixed',
            right: 16,
            bottom: 16,
            left: 16,
            zIndex: 9999,
            padding: '12px 16px',
            borderRadius: 6,
            background: '#FEF2F2',
            color: '#B91C1C',
            fontSize: 13,
          }}
        >
          {logoutError}
        </p>
      ) : null}

      <Routes>
        <Route
          path="/accept-invitation"
          element={
            initializing ? (
              <LoadingScreen />
            ) : !session ? (
              <AuthScreen
                onSignedIn={beginReveal}
                onSignInFailed={
                  cancelReveal
                }
              />
            ) : (
              <AcceptInvitationPage
                email={
                  session.user.email ?? ''
                }
                onSignOut={signOut}
              />
            )
          }
        />

        <Route
          path="/auth/callback"
          element={
            <Navigate
              to="/"
              replace
            />
          }
        />

        <Route
          path="/auth/reset-password"
          element={
            passwordRecoveryComplete ? (
              <Navigate
                to="/"
                replace
              />
            ) : (
              <AuthScreen
                recoveryMode
                onRecoveryComplete={
                  finishPasswordRecovery
                }
              />
            )
          }
        />

        <Route
          path="*"
          element={
            initializing ? (
              <LoadingScreen />
            ) : showAuthScreen ? (
              <AuthScreen
                onSignedIn={beginReveal}
                onSignInFailed={
                  cancelReveal
                }
              />
            ) : (
              <BusinessArea
                key={session!.user.id}
                accessToken={
                  session!.access_token
                }
                onSignOut={signOut}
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
        background: '#0F2E22',
        color: '#A8CDBC',
        fontFamily:
          'Inter, system-ui, sans-serif',
        fontSize: 13,
        letterSpacing: '0.24em',
        textTransform: 'uppercase',
      }}
    >
      Loading VISION-OS…
    </div>
  );
}