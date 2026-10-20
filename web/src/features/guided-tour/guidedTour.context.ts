import {
  createContext,
  useContext,
} from 'react';

import type {
  TourDefinition,
} from './guidedTour.types';

export type GuidedTourContextValue = {
  isActive: boolean;
  startTour: (
    definition: TourDefinition,
  ) => void;
  endTour: () => void;
};

export const GuidedTourContext =
  createContext<GuidedTourContextValue | null>(
    null,
  );

export function useGuidedTour() {
  const context = useContext(
    GuidedTourContext,
  );

  if (!context) {
    throw new Error(
      'useGuidedTour must be used inside GuidedTourProvider.',
    );
  }

  return context;
}