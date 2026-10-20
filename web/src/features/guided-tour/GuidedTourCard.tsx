import {
  useEffect,
  useRef,
} from 'react';

import type {
  TourCardPosition,
} from './guidedTour.types';

type GuidedTourCardProps = {
  title: string;
  content: string;
  stepNumber: number;
  stepCount: number;
  position: TourCardPosition;
  canGoBack: boolean;
  isLastStep: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onSizeChanged: (
    width: number,
    height: number,
  ) => void;
};

export function GuidedTourCard({
  title,
  content,
  stepNumber,
  stepCount,
  position,
  canGoBack,
  isLastStep,
  onBack,
  onNext,
  onSkip,
  onSizeChanged,
}: GuidedTourCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    card.focus();

    const updateSize = () => {
      const rect = card.getBoundingClientRect();
      onSizeChanged(rect.width, rect.height);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(card);

    return () => {
      observer.disconnect();
    };
  }, [onSizeChanged, stepNumber]);

  const progress = (stepNumber / stepCount) * 100;

  // Map the direction to pupil coordinates (base is cx=50, cy=50)
  const pupilOffset = 8; // How far the eye looks
  let pupilX = 50;
  let pupilY = 50;

  if (position.eyeDirection === 'left') pupilX -= pupilOffset;
  if (position.eyeDirection === 'right') pupilX += pupilOffset;
  if (position.eyeDirection === 'up') pupilY -= pupilOffset;
  if (position.eyeDirection === 'down') pupilY += pupilOffset;

  return (
    <div
      ref={cardRef}
      className={['guided-tour-card', `guided-tour-card--${position.placement}`].join(' ')}
      style={{ top: position.top, left: position.left }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-tour-title"
      aria-describedby="guided-tour-description"
      tabIndex={-1}
    >
      <div className="guided-tour-card__header">
        <div className="guided-tour-card__guide">
          <span className="guided-tour-card__signet" aria-hidden="true">
            <svg
              key={stepNumber}
              width="24"
              height="24"
              viewBox="0 0 100 100"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path 
                d="M10 50 C 30 20, 70 20, 90 50 C 70 80, 30 80, 10 50 Z" 
                stroke="currentColor" 
                strokeWidth="6" 
                strokeLinejoin="round"
              />
              <circle cx="50" cy="50" r="16" stroke="currentColor" strokeWidth="6"/>
              
              {/* The pupil looks towards the target */}
              <circle 
                cx={pupilX} 
                cy={pupilY} 
                r="6" 
                fill="currentColor" 
                className="guided-tour-card__pupil"
              />
            </svg>
          </span>

          <div>
            <span className="guided-tour-card__eyebrow">
              VISION-OS GUIDE
            </span>
            <span className="guided-tour-card__step">
              Step {stepNumber} of {stepCount}
            </span>
          </div>
        </div>

        <button type="button" className="guided-tour-card__skip" onClick={onSkip}>
          Skip tour
        </button>
      </div>

      <div className="guided-tour-card__progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      <div className="guided-tour-card__body">
        <h2 id="guided-tour-title">{title}</h2>
        <p id="guided-tour-description">{content}</p>
      </div>

      <div className="guided-tour-card__footer">
        <button
          type="button"
          className="button button--secondary guided-tour-card__back"
          onClick={onBack}
          disabled={!canGoBack}
        >
          Back
        </button>

        <button
          type="button"
          className="button button--primary guided-tour-card__next"
          onClick={onNext}
        >
          {isLastStep ? 'Finish' : 'Next'}
        </button>
      </div>
    </div>
  );
}