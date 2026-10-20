import type {
  ReactNode,
} from 'react';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  createPortal,
} from 'react-dom';

import {
  GuidedTourContext,
} from './guidedTour.context';

import { GuidedTourOverlay } from
  './GuidedTourOverlay';

import {
  findTourTarget,
  isTourTargetVisible,
  toTourTargetRect,
} from './guidedTour.utils';

import type {
  TourDefinition,
  TourStep,
  TourTargetRect,
} from './guidedTour.types';

import './guidedTour.css';

type ActiveTour = {
  definition: TourDefinition;
  steps: TourStep[];
  stepIndex: number;
};

type GuidedTourProviderProps = {
  children: ReactNode;
  permissions: string[];
};

export function GuidedTourProvider({
  children,
  permissions,
}: GuidedTourProviderProps) {
  const [activeTour, setActiveTour] =
    useState<ActiveTour | null>(null);

  const [
    targetRect,
    setTargetRect,
  ] = useState<TourTargetRect | null>(
    null,
  );

  const previousFocusRef =
    useRef<HTMLElement | null>(null);

  const currentStep =
    activeTour?.steps[
      activeTour.stepIndex
    ] ?? null;

  const endTour = useCallback(() => {
    setActiveTour(null);
    setTargetRect(null);

    window.setTimeout(() => {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }, 0);
  }, []);

  const startTour = useCallback(
    (definition: TourDefinition) => {
      const availableSteps =
        definition.steps.filter(
          (step) =>
            !step.requiredPermission ||
            permissions.includes(
              step.requiredPermission,
            ),
        );

      if (availableSteps.length === 0) {
        return;
      }

      previousFocusRef.current =
        document.activeElement instanceof
        HTMLElement
          ? document.activeElement
          : null;

      setTargetRect(null);

      setActiveTour({
        definition,
        steps: availableSteps,
        stepIndex: 0,
      });
    },
    [permissions],
  );

  const goToNextStep =
    useCallback(() => {
      setActiveTour((current) => {
        if (!current) {
          return null;
        }

        if (
          current.stepIndex >=
          current.steps.length - 1
        ) {
          window.setTimeout(() => {
            setTargetRect(null);

            previousFocusRef.current?.focus();
            previousFocusRef.current =
              null;
          }, 0);

          return null;
        }

        setTargetRect(null);

        return {
          ...current,
          stepIndex:
            current.stepIndex + 1,
        };
      });
    }, []);

  const goToPreviousStep =
    useCallback(() => {
      setActiveTour((current) => {
        if (
          !current ||
          current.stepIndex === 0
        ) {
          return current;
        }

        setTargetRect(null);

        return {
          ...current,
          stepIndex:
            current.stepIndex - 1,
        };
      });
    }, []);

  useEffect(() => {
    if (!currentStep) {
      return;
    }

    let cancelled = false;
    let animationFrameId = 0;
    let retryTimeoutId = 0;
    let resizeObserver:
      | ResizeObserver
      | null = null;

    const element = findTourTarget(
      currentStep.target,
    );

    if (
      !element ||
      !isTourTargetVisible(element)
    ) {
      retryTimeoutId =
        window.setTimeout(() => {
          if (!cancelled) {
            goToNextStep();
          }
        }, 100);

      return () => {
        cancelled = true;

        window.clearTimeout(
          retryTimeoutId,
        );
      };
    }

    const reducedMotion =
      window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;

    element.scrollIntoView({
      behavior: reducedMotion
        ? 'auto'
        : 'smooth',
      block: 'center',
      inline: 'nearest',
    });

    const updatePosition = () => {
      if (
        cancelled ||
        !isTourTargetVisible(element)
      ) {
        return;
      }

      setTargetRect(
        toTourTargetRect(
          element.getBoundingClientRect(),
        ),
      );
    };

    let frameCount = 0;

    const settlePosition = () => {
      updatePosition();
      frameCount += 1;

      if (frameCount < 18) {
        animationFrameId =
          window.requestAnimationFrame(
            settlePosition,
          );
      }
    };

    animationFrameId =
      window.requestAnimationFrame(
        settlePosition,
      );

    resizeObserver =
      new ResizeObserver(updatePosition);

    resizeObserver.observe(element);

    window.addEventListener(
      'resize',
      updatePosition,
    );

    window.addEventListener(
      'scroll',
      updatePosition,
      true,
    );

    return () => {
      cancelled = true;

      window.cancelAnimationFrame(
        animationFrameId,
      );

      window.clearTimeout(
        retryTimeoutId,
      );

      resizeObserver?.disconnect();

      window.removeEventListener(
        'resize',
        updatePosition,
      );

      window.removeEventListener(
        'scroll',
        updatePosition,
        true,
      );
    };
  }, [
    currentStep,
    goToNextStep,
  ]);

  useEffect(() => {
    if (!activeTour) {
      return;
    }

    const handleKeyDown = (
      event: KeyboardEvent,
    ) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        endTour();
        return;
      }

      if (
        event.key === 'ArrowRight' ||
        event.key === 'Enter'
      ) {
        event.preventDefault();
        goToNextStep();
        return;
      }

      if (
        event.key === 'ArrowLeft'
      ) {
        event.preventDefault();
        goToPreviousStep();
      }
    };

    document.addEventListener(
      'keydown',
      handleKeyDown,
    );

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown,
      );
    };
  }, [
    activeTour,
    endTour,
    goToNextStep,
    goToPreviousStep,
  ]);

  const contextValue = useMemo(
    () => ({
      isActive: Boolean(activeTour),
      startTour,
      endTour,
    }),
    [
      activeTour,
      endTour,
      startTour,
    ],
  );

  return (
    <GuidedTourContext.Provider
      value={contextValue}
    >
      {children}

      {activeTour &&
      currentStep &&
      targetRect
        ? createPortal(
            <GuidedTourOverlay
              title={currentStep.title}
              content={
                currentStep.content
              }
              placement={
                currentStep.placement ??
                'auto'
              }
              targetRect={targetRect}
              spotlightPadding={
                currentStep
                  .spotlightPadding ?? 8
              }
              stepNumber={
                activeTour.stepIndex + 1
              }
              stepCount={
                activeTour.steps.length
              }
              canGoBack={
                activeTour.stepIndex > 0
              }
              isLastStep={
                activeTour.stepIndex ===
                activeTour.steps.length -
                  1
              }
              onBack={
                goToPreviousStep
              }
              onNext={
                goToNextStep
              }
              onSkip={endTour}
            />,
            document.body,
          )
        : null}
    </GuidedTourContext.Provider>
  );
}