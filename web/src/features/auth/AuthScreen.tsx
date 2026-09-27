import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Field } from '../../components/ui/Field';
import { NerveDiagram } from './NerveDiagram';
import { SignalField } from './SignalField';
import { NervePulseProvider, useNervePulse } from './NervePulse';
import './AuthScreen.css';

function callbackError(): string {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  return (
    query.get('error_description') ??
    hash.get('error_description') ??
    ''
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
      />
      <path
        fill="#34A853"
        d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7A21.99 21.99 0 0 0 24 46z"
      />
      <path
        fill="#FBBC05"
        d="M11.69 28.18A13.2 13.2 0 0 1 11 24c0-1.45.25-2.86.69-4.18v-5.7H4.34A21.99 21.99 0 0 0 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
      />
      <path
        fill="#EA4335"
        d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2A21.99 21.99 0 0 0 4.34 14.12l7.35 5.7C13.42 14.62 18.27 10.75 24 10.75z"
      />
    </svg>
  );
}

function SignalFieldWithPulse() {
  const { pulse } = useNervePulse();
  return (
    <SignalField
      className="auth__signal-field"
      onPulse={(moduleId) => pulse(moduleId, 900)}
    />
  );
}

export default function AuthScreen({
  onSignedIn,
  onSignInFailed,
}: {
  onSignedIn?: () => void;
  onSignInFailed?: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(callbackError);
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const [ignite, setIgnite] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    setBusy(true);

    // Only login mode runs the ignition sequence. Register mode
    // goes through email confirmation and has no session transition.
    const runsIgnition = mode === 'login';

    if (runsIgnition) {
      setIgnite(true);
      // Set the hold BEFORE awaiting Supabase so App.tsx has
      // committed to keeping AuthScreen mounted by the time the
      // session event fires.
      onSignedIn?.();
    }

    try {
      if (mode === 'register') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (authError) throw authError;
        if (!data.session) setConfirmationEmail(email.trim());
      } else {
        const { error: authError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });

        if (authError) throw authError;
      }

      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Please try again.',
      );

      // Login failed — release the hold and reset the animation.
      setIgnite(false);
      onSignInFailed?.();
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setError('');

    try {
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (authError) throw authError;

      // Google sign-in redirects away; no local transition needed.
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google sign-in failed.',
      );
    }
  }

  function switchMode(next: 'login' | 'register') {
    if (next === mode) return;

    setMode(next);
    setPassword('');
    setConfirmPassword('');
    setError('');
    setIgnite(false);
  }

  if (confirmationEmail) {
    return (
      <NervePulseProvider>
        <div className="auth">
          <aside className="auth__left">
            <SignalFieldWithPulse />

            <div className="auth__hero">
              <NerveDiagram />

              <div className="auth__brand">
                <span className="auth__brand-name">VISION-OS</span>
                <span className="auth__brand-tagline">
                  Integrated compliance &amp; business operations
                </span>
              </div>
            </div>
          </aside>

          <main className="auth__right">
            <div className="auth__form">
              <header className="auth__heading">
                <h1 className="auth__welcome">Check your email</h1>
                <p className="auth__subtitle">
                  We sent a confirmation link to{' '}
                  <strong>{confirmationEmail}</strong>.
                </p>
              </header>

              <p className="auth__notice">
                Open the link to confirm your account, then sign in.
              </p>

              <Button
                variant="primary"
                size="lg"
                block
                onClick={() => {
                  setConfirmationEmail('');
                  switchMode('login');
                }}
              >
                Back to sign in
              </Button>
            </div>
          </main>
        </div>
      </NervePulseProvider>
    );
  }

  return (
    <NervePulseProvider>
      <div className="auth">
        <aside className="auth__left">
          <SignalFieldWithPulse />

          <div className="auth__hero">
            <NerveDiagram ignite={ignite} />

            <div className="auth__brand">
              <span className="auth__brand-name">VISION-OS</span>
              <span className="auth__brand-tagline">
                Integrated compliance &amp; business operations
              </span>
            </div>
          </div>
        </aside>

        <main className="auth__right">
          <form className="auth__form" onSubmit={submit}>
            <div key={mode} className="auth__swap">
              <header className="auth__heading">
                <h1 className="auth__welcome">
                  {mode === 'login'
                    ? 'Welcome back'
                    : 'Create your workspace'}
                </h1>
                <p className="auth__subtitle">
                  {mode === 'login'
                    ? 'Sign in to your VISION-OS workspace.'
                    : 'Start with your account. Set up your business next.'}
                </p>
              </header>

              <fieldset
                className="auth__fields"
                disabled={busy || ignite}
                style={{ border: 0, padding: 0, margin: 0 }}
              >
                <Field label="Email address" htmlFor="auth-email">
                  <Input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </Field>

                <Field label="Password" htmlFor="auth-password">
                  <Input
                    id="auth-password"
                    type="password"
                    autoComplete={
                      mode === 'login'
                        ? 'current-password'
                        : 'new-password'
                    }
                    required
                    value={password}
                    onChange={(event) =>
                      setPassword(event.target.value)
                    }
                  />
                </Field>

                {mode === 'register' && (
                  <Field
                    label="Confirm password"
                    htmlFor="auth-confirm"
                  >
                    <Input
                      id="auth-confirm"
                      type="password"
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                    />
                  </Field>
                )}

                {mode === 'login' && (
                  <div className="auth__row">
                    <button
                      type="button"
                      className="auth__link"
                      onClick={() => {
                        window.alert(
                          'Password reset is not yet available. Contact your administrator.',
                        );
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </fieldset>

              {error && (
                <p className="auth__error" role="alert">
                  {error}
                </p>
              )}

              <div className="auth__actions">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  block
                  loading={busy || ignite}
                >
                  {mode === 'login' ? 'Sign in' : 'Create account'}
                </Button>

                <div className="auth__divider">
                  <span className="auth__divider-line" />
                  <span className="auth__divider-text">or</span>
                  <span className="auth__divider-line" />
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  block
                  disabled={busy || ignite}
                  leadingIcon={<GoogleMark />}
                  onClick={() => void signInWithGoogle()}
                >
                  Continue with Google
                </Button>
              </div>

              <div className="auth__footer">
                {mode === 'login' ? (
                  <>
                    <span>New to VISION-OS?</span>
                    <button
                      type="button"
                      className="auth__link"
                      onClick={() => switchMode('register')}
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    <span>Already have an account?</span>
                    <button
                      type="button"
                      className="auth__link"
                      onClick={() => switchMode('login')}
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            </div>
          </form>
        </main>
      </div>
    </NervePulseProvider>
  );
}