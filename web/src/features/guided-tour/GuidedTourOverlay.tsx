import {
  useCallback,
  useMemo,
  useState,
} from 'react';

import { GuidedTourCard } from
  './GuidedTourCard';

import {
  calculateTourCardPosition,
} from './guidedTour.utils';

import type {
  TourCardSize,
  TourPlacement,
  TourTargetRect,
} from './guidedTour.types';

type GuidedTourOverlayProps = {
  title: string;
  content: string;
  placement: TourPlacement;
  targetRect: TourTargetRect;
  spotlightPadding: number;
  stepNumber: number;
  stepCount: number;
  canGoBack: boolean;
  isLastStep: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
};

export function GuidedTourOverlay({
  title,
  content,
  placement,
  targetRect,
  spotlightPadding,
  stepNumber,
  stepCount,
  canGoBack,
  isLastStep,
  onBack,
  onNext,
  onSkip,
}: GuidedTourOverlayProps) {
  const [cardSize, setCardSize] =
    useState<TourCardSize>({
      width: 360,
      height: 270,
    });

  const paddedTarget =
    useMemo<TourTargetRect>(() => {
      const left = Math.max(
        8,
        targetRect.left -
          spotlightPadding,
      );

      const top = Math.max(
        8,
        targetRect.top -
          spotlightPadding,
      );

      const right = Math.min(
        window.innerWidth - 8,
        targetRect.right +
          spotlightPadding,
      );

      const bottom = Math.min(
        window.innerHeight - 8,
        targetRect.bottom +
          spotlightPadding,
      );

      return {
        top,
        right,
        bottom,
        left,
        width: right - left,
        height: bottom - top,
      };
    }, [
      spotlightPadding,
      targetRect,
    ]);

  const cardPosition = useMemo(
    () =>
      calculateTourCardPosition(
        paddedTarget,
        cardSize,
        placement,
      ),
    [
      cardSize,
      paddedTarget,
      placement,
    ],
  );

  const handleSizeChanged =
    useCallback(
      (
        width: number,
        height: number,
      ) => {
        setCardSize((current) => {
          if (
            Math.abs(
              current.width - width,
            ) < 1 &&
            Math.abs(
              current.height - height,
            ) < 1
          ) {
            return current;
          }

          return {
            width,
            height,
          };
        });
      },
      [],
    );

  const maskId =
    'vision-guided-tour-mask';

  // Calculate the Path for the Neural Trace
  const targetCenter = {
    x: paddedTarget.left + paddedTarget.width / 2,
    y: paddedTarget.top + paddedTarget.height / 2,
  };

  const tracePath = `M ${cardPosition.cardCenter.x} ${cardPosition.cardCenter.y} 
                     L ${targetCenter.x} ${targetCenter.y}`;

  return (
    <div className="guided-tour">
      <div
        className="guided-tour__interaction-layer"
        aria-hidden="true"
      />

      <svg
        className="guided-tour__shade"
        width="100%"
        height="100%"
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect
              width="100%"
              height="100%"
              fill="white"
            />
            <rect
              style={{
                transition: 'all 600ms cubic-bezier(0.25, 1, 0.5, 1)',
              }}
              x={paddedTarget.left}
              y={paddedTarget.top}
              width={paddedTarget.width}
              height={paddedTarget.height}
              rx="12"
              fill="black"
            />
          </mask>
        </defs>

        <rect
          width="100%"
          height="100%"
          className="guided-tour__shade-fill"
          mask={`url(#${maskId})`}
        />

        {/* The Neural Trace Line */}
        <path
          key={stepNumber} // Forces animation to restart on step change
          d={tracePath}
          className="guided-tour__neural-trace"
        />
      </svg>

      <div
        className="guided-tour__spotlight"
        style={{
          top: paddedTarget.top,
          left: paddedTarget.left,
          width: paddedTarget.width,
          height: paddedTarget.height,
        }}
        aria-hidden="true"
      />

      <GuidedTourCard
        title={title}
        content={content}
        stepNumber={stepNumber}
        stepCount={stepCount}
        position={cardPosition}
        canGoBack={canGoBack}
        isLastStep={isLastStep}
        onBack={onBack}
        onNext={onNext}
        onSkip={onSkip}
        onSizeChanged={
          handleSizeChanged
        }
      />
    </div>
  );
}