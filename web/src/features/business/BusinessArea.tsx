import {
  useEffect,
  useState,
} from 'react';

import {
  ApiError,
  getBusinessContext,
} from '../../lib/businessApi';

import type {
  BusinessContext,
} from '../../lib/businessApi';

import { AppRouter } from
  '../../app/AppRouter';

import { AppShell } from
  '../../app/AppShell';

import {
  Button,
  PageHeader,
} from '../../components/ui';

import { GuidedTourProvider } from
  '../guided-tour/GuidedTourProvider';

import BusinessSetup from
  './BusinessSetup';

type LoadState =
  | {
      kind: 'loading';
    }
  | {
      kind: 'ready';
      context: BusinessContext;
    }
  | {
      kind: 'error';
      message: string;
      status: number;
    };

export function BusinessArea({
  accessToken,
  onSignOut,
}: {
  accessToken: string;
  onSignOut: () => void;
}) {
  const [state, setState] =
    useState<LoadState>({
      kind: 'loading',
    });

  const [attempt, setAttempt] =
    useState(0);

  function reload() {
    setState({
      kind: 'loading',
    });

    setAttempt(
      (current) => current + 1,
    );
  }

  useEffect(() => {
    let active = true;

    getBusinessContext()
      .then((context) => {
        if (!active) {
          return;
        }

        setState({
          kind: 'ready',
          context,
        });
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }

        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load your workspace.',
          status:
            error instanceof ApiError
              ? error.status
              : 0,
        });
      });

    return () => {
      active = false;
    };
  }, [
    accessToken,
    attempt,
  ]);

  if (state.kind === 'loading') {
    return (
      <section
        className="stack stack-4"
        style={{
          padding: 40,
        }}
      >
        <PageHeader title="Opening your workspace…" />
      </section>
    );
  }

  if (state.kind === 'error') {
    const title =
      state.status === 403
        ? 'Workspace access disabled'
        : state.status === 401
          ? 'Please sign in again'
          : 'We could not load your workspace';

    return (
      <section
        className="stack stack-4"
        style={{
          padding: 40,
        }}
      >
        <PageHeader title={title} />

        <p
          className="auth__error"
          role="alert"
        >
          {state.message}
        </p>

        {state.status === 401 ? (
          <p className="text-secondary">
            Use Sign out, then sign in
            again.
          </p>
        ) : null}

        <div>
          <Button
            variant="primary"
            onClick={reload}
          >
            Try again
          </Button>
        </div>
      </section>
    );
  }

  if (
    state.context.onboarding_required
  ) {
    return (
      <BusinessSetup
        onComplete={reload}
      />
    );
  }

  return (
    <GuidedTourProvider
      permissions={
        state.context.permissions
      }
    >
      <AppShell
        key={
          state.context.business
            .business_id
        }
        context={state.context}
        onSignOut={onSignOut}
      >
        <AppRouter
          context={state.context}
        />
      </AppShell>
    </GuidedTourProvider>
  );
}