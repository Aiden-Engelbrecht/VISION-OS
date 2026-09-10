import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';

function callbackError(): string {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));

  return (
    query.get('error_description') ??
    hash.get('error_description') ??
    ''
  );
}

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(callbackError);
  const [confirmationEmail, setConfirmationEmail] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    setBusy(true);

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

        if (!data.session) {
          setConfirmationEmail(email.trim());
        }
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
    } finally {
      setBusy(false);
    }
  }

  if (confirmationEmail) {
    return (
      <section className="panel">
        <p className="eyebrow">CHECK YOUR EMAIL</p>
        <h1>Confirm your account</h1>
        <p className="muted">
          Check {confirmationEmail} for a confirmation link.
          Open it to confirm your account, then sign in.
        </p>
        <p className="muted">
          Already registered? You can return to sign in.
        </p>
        <button
          className="primary"
          onClick={() => {
            setConfirmationEmail('');
            setMode('login');
            setError('');
          }}
        >
          Back to sign in
        </button>
      </section>
    );
  }

  return (
    <section className="panel">
      <p className="eyebrow">YOUR BUSINESS, CONNECTED</p>
      <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
      <p className="muted">
        {mode === 'login'
          ? 'Sign in to your VISION-OS workspace.'
          : 'Start with your account. Set up your business next.'}
      </p>

      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />

          {mode === 'register' && (
            <>
              <label htmlFor="confirm-password">Confirm password</label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
              />
            </>
          )}

          {error && <p className="error" role="alert">{error}</p>}

          <button className="primary" type="submit">
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>

          <button
            className="text-button"
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setPassword('');
              setConfirmPassword('');
              setError('');
            }}
          >
            {mode === 'login'
              ? 'New to VISION-OS? Create an account'
              : 'Already have an account? Sign in'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}