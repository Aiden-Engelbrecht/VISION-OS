type SubmissionStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'returned_for_action'
  | 'verified'
  | 'not_verified'
  | 'expired'
  | 'withdrawn';

type SubmissionJourneyPanelProps = {
  status: SubmissionStatus;
};

const steps = [
  'Prepare',
  'Send',
  'Review',
  'Action',
];

function currentStep(status: SubmissionStatus): number {
  if (status === 'draft') {
    return 0;
  }

  if (
    status === 'submitted' ||
    status === 'under_review'
  ) {
    return 2;
  }

  return 3;
}

function statusMessage(status: SubmissionStatus): string {
  switch (status) {
    case 'draft':
      return 'Ready when you are';

    case 'submitted':
    case 'under_review':
      return 'With reviewer';

    case 'returned_for_action':
      return 'Action required';

    case 'verified':
      return 'Review complete';

    case 'not_verified':
      return 'Outcome needs attention';

    case 'expired':
      return 'Submission expired';

    case 'withdrawn':
      return 'Request withdrawn';
  }
}

export function SubmissionJourneyPanel({
  status,
}: SubmissionJourneyPanelProps) {
  const activeStep = currentStep(status);
  const withdrawn = status === 'withdrawn';

  return (
    <section
      className={[
        'vh__journey-bar',
        withdrawn ? 'is-withdrawn' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label="Submission progress"
    >
      <div className="vh__journey-bar-title">
        <span>
          {withdrawn
            ? 'Request state'
            : 'Where you are now'}
        </span>

        <strong>{statusMessage(status)}</strong>
      </div>

      <ol className="vh__journey-steps">
        {steps.map((step, index) => {
          const isComplete =
            !withdrawn && index < activeStep;

          const isCurrent =
            !withdrawn && index === activeStep;

          return (
            <li
              key={step}
              className={[
                'vh__journey-step',
                isComplete ? 'is-complete' : '',
                isCurrent ? 'is-current' : '',
                withdrawn ? 'is-inactive' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span
                className="vh__journey-number"
                aria-hidden="true"
              >
                {isComplete ? '✓' : index + 1}
              </span>

              <span>{step}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}