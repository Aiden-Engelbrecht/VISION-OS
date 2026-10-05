import { useEffect, useState } from 'react';

import {
  ComplianceIntelligenceApiError,
  getDraftCatalogue,
  getFrameworkCatalogue,
} from '../../lib/complianceIntelligenceApi';

import type { FrameworkTemplate } from '../../lib/complianceIntelligenceApi';

export type CatalogueEntry = FrameworkTemplate & {
  review_status: 'draft' | 'verified' | 'retired';
};

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; status: number }
  | { kind: 'ready'; templates: CatalogueEntry[] };

export function useFrameworkCatalogue(includeDrafts = false) {
  const [state, setState] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    const fetch = includeDrafts
      ? getDraftCatalogue(controller.signal)
      : getFrameworkCatalogue(controller.signal);

    fetch
      .then((data) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'ready',
          templates: data.templates as CatalogueEntry[],
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setState({
          kind: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Could not load the catalogue.',
          status:
            error instanceof ComplianceIntelligenceApiError
              ? error.status
              : 0,
        });
      });

    return () => controller.abort();
  }, [includeDrafts, attempt]);

  return {
    state,
    reload: () => setAttempt((v) => v + 1),
  };
}