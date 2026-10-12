import {
  useState,
  type FormEvent,
} from 'react';

import {
  useNavigate,
  useSearchParams,
} from 'react-router-dom';

import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';

import { acceptBusinessInvitation } from '../../lib/invitationsApi';
import { supabase } from '../../lib/supabase';

import './AcceptInvitationPage.css';

type AcceptInvitationPageProps = {
  email: string;
  onSignOut: () => Promise<void>;
};

function readInvitationId(value: string | null): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const invitationId = Number(value);

  return Number.isSafeInteger(invitationId)
    ? invitationId
    : null;
}

export default function AcceptInvitationPage({
  email,
  onSignOut,
}: AcceptInvitationPageProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const invitationId = readInvitationId(
    searchParams.get('invitation'),
  );

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] =
    useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!invitationId) {
      setError('This invitation link is invalid.');
      return;
    }

    if (
      firstName.trim().length === 0 ||
      lastName.trim().length === 0
    ) {
      setError('Provide your first and last name.');
      return;
    }

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const { error: passwordError } =
        await supabase.auth.updateUser({
          password,
        });

      if (passwordError) {
        throw passwordError;
      }

      await acceptBusinessInvitation(invitationId, {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
      });

      navigate('/', { replace: true });
    } catch (acceptError) {
      setError(
        acceptError instanceof Error
          ? acceptError.message
          : 'Could not accept the invitation. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!invitationId) {
    return (
      <main className="accept-invitation">
        <section className="accept-invitation__card">
          <span className="accept-invitation__eyebrow">
            VISION-OS
          </span>

          <h1>Invalid invitation</h1>

          <p>
            This invitation link is incomplete or invalid. Ask
            the business to send you a new invitation.
          </p>

          <Button
            variant="secondary"
            onClick={() => {
              void onSignOut();
            }}
          >
            Sign out
          </Button>
        </section>
      </main>
    );
  }

  return (
    <main className="accept-invitation">
      <section
        className="accept-invitation__card"
        aria-labelledby="accept-invitation-title"
      >
        <span className="accept-invitation__eyebrow">
          VISION-OS
        </span>

        <h1 id="accept-invitation-title">
          Complete your invitation
        </h1>

        <p className="accept-invitation__intro">
          You have been invited to join a business in
          VISION-OS. Create your profile and password to
          activate your access.
        </p>

        <div className="accept-invitation__email">
          <span>Invitation email</span>
          <strong>{email || 'Signed-in account'}</strong>
        </div>

        <form
          className="accept-invitation__form"
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
        >
          {error ? (
            <p
              className="accept-invitation__error"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="accept-invitation__name-grid">
            <Field
              label="First name"
              htmlFor="accept-invitation-first-name"
            >
              <Input
                id="accept-invitation-first-name"
                value={firstName}
                maxLength={100}
                autoComplete="given-name"
                disabled={submitting}
                onChange={(event) =>
                  setFirstName(event.target.value)
                }
                required
                autoFocus
              />
            </Field>

            <Field
              label="Last name"
              htmlFor="accept-invitation-last-name"
            >
              <Input
                id="accept-invitation-last-name"
                value={lastName}
                maxLength={100}
                autoComplete="family-name"
                disabled={submitting}
                onChange={(event) =>
                  setLastName(event.target.value)
                }
                required
              />
            </Field>
          </div>

          <Field
            label="Create password"
            htmlFor="accept-invitation-password"
            hint="Use at least 8 characters."
          >
            <Input
              id="accept-invitation-password"
              type="password"
              value={password}
              minLength={8}
              autoComplete="new-password"
              disabled={submitting}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              required
            />
          </Field>

          <Field
            label="Confirm password"
            htmlFor="accept-invitation-confirm-password"
          >
            <Input
              id="accept-invitation-confirm-password"
              type="password"
              value={confirmPassword}
              minLength={8}
              autoComplete="new-password"
              disabled={submitting}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              required
            />
          </Field>

          <Button
            variant="primary"
            type="submit"
            block
            loading={submitting}
          >
            Activate access
          </Button>
        </form>

        <button
          type="button"
          className="accept-invitation__sign-out"
          disabled={submitting}
          onClick={() => {
            void onSignOut();
          }}
        >
          Not your email? Sign out
        </button>
      </section>
    </main>
  );
}