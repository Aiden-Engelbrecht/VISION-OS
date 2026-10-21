import {
  useState,
} from 'react';

import type {
  FormEvent,
  ReactNode,
} from 'react';

import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { supabase } from '../../lib/supabase';

import { NerveDiagram } from './NerveDiagram';

import {
  NervePulseProvider,
  useNervePulse,
} from './NervePulse';

import { SignalField } from './SignalField';

import './AuthScreen.css';

type AuthMode =
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'reset-password';

type AuthScreenProps = {
  onSignedIn?: () => void;
  onSignInFailed?: () => void;
  onRecoveryComplete?: () => void;
  recoveryMode?: boolean;
};

function callbackError(): string {
  const query = new URLSearchParams(
    window.location.search,
  );

  const hash = new URLSearchParams(
    window.location.hash.slice(1),
  );

  return (
    query.get('error_description') ??
    hash.get('error_description') ??
    ''
  );
}

function SignalFieldWithPulse() {
  const { pulse } = useNervePulse();

  return (
    <SignalField
      className="auth__signal-field"
      onPulse={(moduleId) =>
        pulse(moduleId, 900)
      }
    />
  );
}

function AuthLayout({
  children,
  ignite = false,
}: {
  children: ReactNode;
  ignite?: boolean;
}) {
  return (
    <NervePulseProvider>
      <div className="auth">
        <aside className="auth__left">
          <SignalFieldWithPulse />

          <div className="auth__hero">
            <NerveDiagram ignite={ignite} />

            <div className="auth__brand">
              <span className="auth__brand-name">
                VISION-OS
              </span>

              <span className="auth__brand-tagline">
                Integrated compliance &amp; business
                operations
              </span>
            </div>
          </div>
        </aside>

        <main className="auth__right">
          {children}
        </main>
      </div>
    </NervePulseProvider>
  );
}

export default function AuthScreen({
  onSignedIn,
  onSignInFailed,
  onRecoveryComplete,
  recoveryMode = false,
}: AuthScreenProps) {
  const [mode, setMode] =
    useState<AuthMode>(
      recoveryMode
        ? 'reset-password'
        : 'login',
    );

  const [email, setEmail] =
    useState('');

  const [password, setPassword] =
    useState('');

  const [
    confirmPassword,
    setConfirmPassword,
  ] = useState('');

  const [busy, setBusy] =
    useState(false);

  const [error, setError] =
    useState(callbackError);

  const [
    confirmationEmail,
    setConfirmationEmail,
  ] = useState('');

  const [
    recoveryEmail,
    setRecoveryEmail,
  ] = useState('');

  const [
    passwordUpdated,
    setPasswordUpdated,
  ] = useState(false);

  const [ignite, setIgnite] =
    useState(false);

  function clearSensitiveFields() {
    setPassword('');
    setConfirmPassword('');
  }

  function switchMode(next: AuthMode) {
    if (next === mode) {
      return;
    }

    setMode(next);
    clearSensitiveFields();
    setError('');
    setIgnite(false);
    setRecoveryEmail('');
  }

  function validatePassword() {
    if (password.length < 8) {
      setError(
        'Your password must contain at least 8 characters.',
      );

      return false;
    }

    if (password !== confirmPassword) {
      setError(
        'Your passwords do not match.',
      );

      return false;
    }

    return true;
  }

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setError('');

    if (mode === 'forgot-password') {
      await sendRecoveryEmail();
      return;
    }

    if (
      mode === 'register' &&
      !validatePassword()
    ) {
      return;
    }

    if (
      mode === 'reset-password' &&
      !validatePassword()
    ) {
      return;
    }

    setBusy(true);

    const runsIgnition =
      mode === 'login';

    if (runsIgnition) {
      setIgnite(true);
      onSignedIn?.();
    }

    try {
      if (mode === 'register') {
        await registerWithEmail();
      } else if (mode === 'login') {
        await signInWithEmail();
      } else if (
        mode === 'reset-password'
      ) {
        await updatePassword();
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Please try again.',
      );

      setIgnite(false);

      if (runsIgnition) {
        onSignInFailed?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function registerWithEmail() {
    const trimmedEmail =
      email.trim().toLowerCase();

    const {
      data,
      error: authError,
    } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
      options: {
        emailRedirectTo:
          `${window.location.origin}/auth/callback`,
      },
    });

    if (authError) {
      throw authError;
    }

    clearSensitiveFields();

    if (!data.session) {
      setConfirmationEmail(
        trimmedEmail,
      );
    }
  }

  async function signInWithEmail() {
    const {
      error: authError,
    } = await supabase.auth
      .signInWithPassword({
        email: email
          .trim()
          .toLowerCase(),
        password,
      });

    if (authError) {
      throw authError;
    }

    clearSensitiveFields();
  }

  async function sendRecoveryEmail() {
    const trimmedEmail =
      email.trim().toLowerCase();

    if (!trimmedEmail) {
      setError(
        'Enter the email address used for your account.',
      );

      return;
    }

    setBusy(true);

    try {
      const {
        error: authError,
      } = await supabase.auth
        .resetPasswordForEmail(
          trimmedEmail,
          {
            redirectTo:
              `${window.location.origin}/auth/reset-password`,
          },
        );

      if (authError) {
        throw authError;
      }

      /*
       * This response deliberately does not reveal
       * whether the email belongs to an account.
       */
      setRecoveryEmail(trimmedEmail);
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'The recovery email could not be sent.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword() {
    const {
      error: updateError,
    } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      throw updateError;
    }

    clearSensitiveFields();

    /*
     * End the temporary recovery session so the user
     * signs in normally using the new password.
     */
    const {
      error: signOutError,
    } = await supabase.auth.signOut();

    if (signOutError) {
      throw signOutError;
    }

    setPasswordUpdated(true);
  }

  if (confirmationEmail) {
    return (
      <AuthLayout>
        <div className="auth__form">
          <header className="auth__heading">
            <h1 className="auth__welcome">
              Check your email
            </h1>

            <p className="auth__subtitle">
              We sent a confirmation link to{' '}
              <strong>
                {confirmationEmail}
              </strong>
              .
            </p>
          </header>

          <p className="auth__notice">
            Open the link to confirm your
            account, then return to VISION-OS
            and sign in.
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
      </AuthLayout>
    );
  }

  if (recoveryEmail) {
    return (
      <AuthLayout>
        <div className="auth__form">
          <header className="auth__heading">
            <h1 className="auth__welcome">
              Check your email
            </h1>

            <p className="auth__subtitle">
              If an account exists for{' '}
              <strong>
                {recoveryEmail}
              </strong>
              , a secure password-reset link
              has been sent.
            </p>
          </header>

          <p className="auth__notice">
            Open the link in the email to
            choose a new password. Also check
            your spam or junk folder.
          </p>

          <Button
            variant="primary"
            size="lg"
            block
            onClick={() =>
              switchMode('login')
            }
          >
            Back to sign in
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (passwordUpdated) {
    return (
      <AuthLayout>
        <div className="auth__form">
          <header className="auth__heading">
            <h1 className="auth__welcome">
              Password updated
            </h1>

            <p className="auth__subtitle">
              Your new password is ready to
              use.
            </p>
          </header>

          <p className="auth__notice">
            Sign in again using your email
            address and new password.
          </p>

          <Button
            variant="primary"
            size="lg"
            block
            onClick={() => {
              if (onRecoveryComplete) {
                onRecoveryComplete();
                return;
              }

              window.location.assign('/');
            }}
          >
            Continue to sign in
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const isLogin =
    mode === 'login';

  const isRegister =
    mode === 'register';

  const isForgotPassword =
    mode === 'forgot-password';

  const isResetPassword =
    mode === 'reset-password';

  return (
    <AuthLayout ignite={ignite}>
      <form
        className="auth__form"
        onSubmit={submit}
      >
        <div
          key={mode}
          className="auth__swap"
        >
          <header className="auth__heading">
            <h1 className="auth__welcome">
              {isLogin
                ? 'Welcome back'
                : isRegister
                  ? 'Create your workspace'
                  : isForgotPassword
                    ? 'Reset your password'
                    : 'Choose a new password'}
            </h1>

            <p className="auth__subtitle">
              {isLogin
                ? 'Sign in to your VISION-OS workspace.'
                : isRegister
                  ? 'Start with your account. Set up your business next.'
                  : isForgotPassword
                    ? 'Enter your account email and we will send you a secure reset link.'
                    : 'Enter a new password for your VISION-OS account.'}
            </p>
          </header>

          <fieldset
            className="auth__fields"
            disabled={busy || ignite}
            style={{
              border: 0,
              padding: 0,
              margin: 0,
            }}
          >
            {!isResetPassword && (
              <Field
                label="Email address"
                htmlFor="auth-email"
              >
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) =>
                    setEmail(
                      event.target.value,
                    )
                  }
                />
              </Field>
            )}

            {!isForgotPassword && (
              <Field
                label={
                  isResetPassword
                    ? 'New password'
                    : 'Password'
                }
                htmlFor="auth-password"
              >
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    isLogin
                      ? 'current-password'
                      : 'new-password'
                  }
                  minLength={8}
                  required
                  value={password}
                  onChange={(event) =>
                    setPassword(
                      event.target.value,
                    )
                  }
                />
              </Field>
            )}

            {(isRegister ||
              isResetPassword) && (
              <Field
                label={
                  isResetPassword
                    ? 'Confirm new password'
                    : 'Confirm password'
                }
                htmlFor="auth-confirm"
              >
                <Input
                  id="auth-confirm"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(
                      event.target.value,
                    )
                  }
                />
              </Field>
            )}

            {isLogin && (
              <div className="auth__row">
                <button
                  type="button"
                  className="auth__link"
                  onClick={() =>
                    switchMode(
                      'forgot-password',
                    )
                  }
                >
                  Forgot password?
                </button>
              </div>
            )}
          </fieldset>

          {error && (
            <p
              className="auth__error"
              role="alert"
            >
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
              {isLogin
                ? 'Sign in'
                : isRegister
                  ? 'Create account'
                  : isForgotPassword
                    ? 'Send reset link'
                    : 'Update password'}
            </Button>
          </div>

          <div className="auth__footer">
            {isLogin && (
              <>
                <span>
                  New to VISION-OS?
                </span>

                <button
                  type="button"
                  className="auth__link"
                  onClick={() =>
                    switchMode('register')
                  }
                >
                  Create an account
                </button>
              </>
            )}

            {isRegister && (
              <>
                <span>
                  Already have an account?
                </span>

                <button
                  type="button"
                  className="auth__link"
                  onClick={() =>
                    switchMode('login')
                  }
                >
                  Sign in
                </button>
              </>
            )}

            {isForgotPassword && (
              <button
                type="button"
                className="auth__link"
                onClick={() =>
                  switchMode('login')
                }
              >
                Back to sign in
              </button>
            )}

            {isResetPassword && (
              <span>
                Use a secure password that you
                have not used elsewhere.
              </span>
            )}
          </div>
        </div>
      </form>
    </AuthLayout>
  );
}