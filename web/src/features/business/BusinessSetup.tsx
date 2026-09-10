import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, onboardBusiness } from '../../lib/businessApi';

type Props = {
  onComplete: () => void;
};

export default function BusinessSetup({ onComplete }: Props) {
  const [businessName, setBusinessName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!businessName.trim() || !firstName.trim() || !lastName.trim()) {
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
        // Another tab or an earlier request may have completed setup.
        onComplete();
      } else {
        setError(
          err instanceof Error ? err.message : 'Could not create your business.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <p className="eyebrow">SET UP YOUR WORKSPACE</p>
      <h1>Tell us about your business</h1>
      <p className="muted">
        You will become its Business Owner. We will also create
        your Main Branch.
      </p>

      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label htmlFor="business-name">Business name</label>
          <input
            id="business-name"
            autoComplete="organization"
            required
            maxLength={200}
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
          />

          <div className="name-grid">
            <div>
              <label htmlFor="first-name">First name</label>
              <input
                id="first-name"
                autoComplete="given-name"
                required
                maxLength={100}
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
              />
            </div>

            <div>
              <label htmlFor="last-name">Last name</label>
              <input
                id="last-name"
                autoComplete="family-name"
                required
                maxLength={100}
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
              />
            </div>
          </div>

          {error && <p className="error" role="alert">{error}</p>}

          <button type="submit" className="primary">
            {busy ? 'Creating workspace…' : 'Create my workspace'}
          </button>
        </fieldset>
      </form>
    </section>
  );
}