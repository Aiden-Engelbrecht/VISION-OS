import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { getCurrentApiUser } from '../../lib/api';

export default function AuthConnection() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      if (mode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });

        if (error) throw error;

        setMessage(
          data.session
            ? 'Signed in. You can now check the backend.'
            : 'Check your email for a confirmation link before signing in.',
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) throw error;

        setMessage('Signed in. You can now check the backend.');
      }

      setPassword('');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Authentication failed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkBackend() {
    setBusy(true);
    setMessage('');

    try {
      const result = await getCurrentApiUser();

      setMessage(
        `Express verified your account: ${
          result.user.email ?? result.user.id
        }`,
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not reach the backend.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setMessage('');

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      setPassword('');
      setMessage('Signed out.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Sign-out failed.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (initializing) {
    return <p role="status">Loading your session…</p>;
  }

  return (
    <main
      style={{
        maxWidth: 440,
        margin: '64px auto',
        padding: 24,
        fontFamily: 'Arial, sans-serif',
      }}
    >
      <h1>VISION-OS</h1>

      {session ? (
        <section>
          <p>Signed in as {session.user.email}</p>

          <button
            type="button"
            disabled={busy}
            onClick={checkBackend}
          >
            Check backend connection
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={handleLogout}
          >
            Sign out
          </button>
        </section>
      ) : (
        <form onSubmit={handleSubmit}>
          <h2>{mode === 'login' ? 'Sign in' : 'Create account'}</h2>

          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            disabled={busy}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            style={{ display: 'block', width: '100%', marginBottom: 16 }}
          />

          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={
              mode === 'login' ? 'current-password' : 'new-password'
            }
            required
            disabled={busy}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            style={{ display: 'block', width: '100%', marginBottom: 16 }}
          />

          <button type="submit" disabled={busy}>
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Register'}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(mode === 'login' ? 'register' : 'login');
              setPassword('');
              setMessage('');
            }}
          >
            {mode === 'login'
              ? 'Create an account'
              : 'Already registered? Sign in'}
          </button>
        </form>
      )}

      <p role="status" aria-live="polite">
        {message}
      </p>
    </main>
  );
}