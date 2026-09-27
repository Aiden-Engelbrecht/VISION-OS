import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import {
  ApiError,
  getBusinessContext,
} from './lib/businessApi';
import type { BusinessContext } from './lib/businessApi';
import AuthScreen from './features/auth/AuthScreen';
import BusinessSetup from './features/business/BusinessSetup';
import Workspace from './features/business/Workspace';
import SplashScreen from './features/splash/SplashScreen';
import './vision.css';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; context: BusinessContext }
  | { kind: 'error'; message: string; status: number };

/* How long to keep AuthScreen mounted after a successful sign-in
   so the nerve-diagram ignition sequence can finish. */
const REVEAL_HOLD_MS = 1700;

function BusinessArea({ accessToken }: { accessToken: string }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  function reload() {
    setState({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }

  useEffect(() => {
    let active = true;

    getBusinessContext()
      .then((context) => {
        if (active) setState({ kind: 'ready', context });
      })
      .catch((error: unknown) => {
        if (!active) return;

        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load your workspace.',
          status: error instanceof ApiError ? error.status : 0,
        });
      });

    return () => {
      active = false;
    };
  }, [accessToken, attempt]);

  if (state.kind === 'loading') {
    return (
      <section className="panel" role="status">
        <p className="eyebrow">VISION-OS</p>
        <h1>Opening your workspace…</h1>
      </section>
    );
  }

  if (state.kind === 'error') {
    return (
      <section className="panel">
        <h1>
          {state.status === 403
            ? 'Workspace access disabled'
            : state.status === 401
              ? 'Please sign in again'
              : 'We could not load your workspace'}
        </h1>

        <p className="error" role="alert">{state.message}</p>

        {state.status === 401 && (
          <p className="muted">
            Use Sign out above, then sign in again.
          </p>
        )}

        <button className="primary" onClick={reload}>
          Try again
        </button>
      </section>
    );
  }

  if (state.context.onboarding_required) {
    return <BusinessSetup onComplete={reload} />;
  }

  return (
    <Workspace
      key={state.context.business.business_id}
      context={state.context}
    />
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  /* Splash gate — plays once per browser session. */
  const [splashDone, setSplashDone] = useState(
    () => sessionStorage.getItem('vision.splash.shown') === '1',
  );

  /* Reveal gate — when a user signs in via the login form, we keep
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

  // While holding for the reveal, keep AuthScreen mounted even
  // though a session exists. Once the hold expires, the workspace
  // renders in its place.
  const showAuthScreen = !session || holdingForReveal;

  return (
    <>
      {!splashDone && <SplashScreen onDone={finishSplash} />}

      {!initializing && showAuthScreen ? (
        <AuthScreen onSignedIn={beginReveal} />
      ) : (
        <div className="vision-app">
          {session && (
            <header className="topbar">
              <a href="/" className="brand" aria-label="VISION-OS home">
                <span className="brand-mark" aria-hidden="true">V</span>
                VISION-OS
              </a>

              <button
                className="secondary"
                onClick={signOut}
                disabled={signingOut}
              >
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </header>
          )}

          {logoutError && (
            <p className="global-error" role="alert">{logoutError}</p>
          )}

          <main className="page">
            {initializing ? (
              <section className="panel" role="status">
                <h1>Loading VISION-OS…</h1>
              </section>
            ) : (
              <BusinessArea
                key={session!.user.id}
                accessToken={session!.access_token}
              />
            )}
          </main>
        </div>
      )}
    </>
  );
}