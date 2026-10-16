import { useState } from 'react';
import type { FormEvent } from 'react';

import {
  ApiError,
  onboardBusiness,
} from '../../lib/businessApi';

import './BusinessSetup.css';

type Props = {
  onComplete: () => void;
};

export default function BusinessSetup({
  onComplete,
}: Props) {
  const [businessName, setBusinessName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setError('');

    if (
      !businessName.trim() ||
      !firstName.trim() ||
      !lastName.trim()
    ) {
      setError('Complete all three fields.');
      return;
    }

    setBusy(true);

    try {
      await onboardBusiness({
        business_name: businessName.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
      });

      onComplete();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Another tab or earlier request may have completed setup.
        onComplete();
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not create your business.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="business-setup">
      <section
        className="business-setup__card"
        aria-labelledby="business-setup-title"
      >
        <header className="business-setup__header">
          <div className="business-setup__brand">
            <span
              className="business-setup__brand-mark"
              aria-hidden="true"
            >
              V
            </span>

            <span className="business-setup__brand-name">
              VISION-OS
            </span>
          </div>

          <p className="business-setup__step">
            WORKSPACE SETUP
          </p>

          <h1
            id="business-setup-title"
            className="business-setup__title"
          >
            Tell us about your business
          </h1>

          <p className="business-setup__description">
            Add your business and owner details to create your
            workspace.
          </p>
        </header>

        <form
          className="business-setup__form"
          onSubmit={submit}
        >
          <fieldset
            className="business-setup__fields"
            disabled={busy}
          >
            <div className="business-setup__field">
              <label htmlFor="business-name">
                Business name
              </label>

              <input
                id="business-name"
                name="businessName"
                type="text"
                autoComplete="organization"
                placeholder="e.g. Greenstone Consulting"
                required
                maxLength={200}
                value={businessName}
                onChange={(event) =>
                  setBusinessName(event.target.value)
                }
              />
            </div>

            <div className="business-setup__name-grid">
              <div className="business-setup__field">
                <label htmlFor="first-name">
                  Your first name
                </label>

                <input
                  id="first-name"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  placeholder="First name"
                  required
                  maxLength={100}
                  value={firstName}
                  onChange={(event) =>
                    setFirstName(event.target.value)
                  }
                />
              </div>

              <div className="business-setup__field">
                <label htmlFor="last-name">
                  Your last name
                </label>

                <input
                  id="last-name"
                  name="lastName"
                  type="text"
                  autoComplete="family-name"
                  placeholder="Last name"
                  required
                  maxLength={100}
                  value={lastName}
                  onChange={(event) =>
                    setLastName(event.target.value)
                  }
                />
              </div>
            </div>

            {error ? (
              <p
                className="business-setup__error"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            <div className="business-setup__note">
              <span
                className="business-setup__note-icon"
                aria-hidden="true"
              >
                i
              </span>

              <p>
                You will be the Business Owner. A Main Branch
                will be created with your workspace.
              </p>
            </div>

            <button
              type="submit"
              className="business-setup__submit"
            >
              <span>
                {busy
                  ? 'Creating your workspace…'
                  : 'Create my workspace'}
              </span>

              {!busy ? (
                <span
                  className="business-setup__submit-arrow"
                  aria-hidden="true"
                >
                  →
                </span>
              ) : null}
            </button>
          </fieldset>
        </form>

        <footer className="business-setup__footer">
          Your workspace details can be updated later.
        </footer>
      </section>
    </main>
  );
}