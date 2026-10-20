import type {
  TourCardPosition,
  TourCardSize,
  TourPlacement,
  TourTargetRect,
} from './guidedTour.types';

const VIEWPORT_MARGIN = 16;
const CARD_GAP = 18;

function clamp(
  value: number,
  minimum: number,
  maximum: number,
) {
  return Math.min(
    Math.max(value, minimum),
    maximum,
  );
}

export function findTourTarget(
  targetName: string,
) {
  const candidates =
    document.querySelectorAll<HTMLElement>(
      '[data-tour]',
    );

  return (
    Array.from(candidates).find(
      (element) =>
        element.dataset.tour === targetName,
    ) ?? null
  );
}

export function isTourTargetVisible(
  element: HTMLElement,
) {
  const style =
    window.getComputedStyle(element);

  const rect =
    element.getBoundingClientRect();

  return (
    style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    Number(style.opacity) !== 0 &&
    rect.width > 0 &&
    rect.height > 0
  );
}

export function toTourTargetRect(
  rect: DOMRect,
): TourTargetRect {
  return {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
}

function availableSpace(
  target: TourTargetRect,
) {
  return {
    top: target.top,
    right:
      window.innerWidth - target.right,
    bottom:
      window.innerHeight - target.bottom,
    left: target.left,
  };
}

function placementFits(
  placement: Exclude<
    TourPlacement,
    'auto'
  >,
  target: TourTargetRect,
  card: TourCardSize,
) {
  const space = availableSpace(target);

  if (placement === 'top') {
    return (
      space.top >=
      card.height +
        CARD_GAP +
        VIEWPORT_MARGIN
    );
  }

  if (placement === 'right') {
    return (
      space.right >=
      card.width +
        CARD_GAP +
        VIEWPORT_MARGIN
    );
  }

  if (placement === 'bottom') {
    return (
      space.bottom >=
      card.height +
        CARD_GAP +
        VIEWPORT_MARGIN
    );
  }

  return (
    space.left >=
    card.width +
      CARD_GAP +
      VIEWPORT_MARGIN
  );
}

function choosePlacement(
  requested: TourPlacement,
  target: TourTargetRect,
  card: TourCardSize,
): Exclude<TourPlacement, 'auto'> {
  const preferred: Array<
    Exclude<TourPlacement, 'auto'>
  > =
    requested === 'auto'
      ? [
          'right',
          'bottom',
          'left',
          'top',
        ]
      : [
          requested,
          'right',
          'bottom',
          'left',
          'top',
        ].filter(
          (
            placement,
            index,
            placements,
          ) =>
            placements.indexOf(
              placement,
            ) === index,
        ) as Array<
          Exclude<TourPlacement, 'auto'>
        >;

  const fittingPlacement =
    preferred.find((placement) =>
      placementFits(
        placement,
        target,
        card,
      ),
    );

  if (fittingPlacement) {
    return fittingPlacement;
  }

  const space = availableSpace(target);

  return (
    Object.entries(space).sort(
      (left, right) =>
        right[1] - left[1],
    )[0]?.[0] ?? 'bottom'
  ) as Exclude<TourPlacement, 'auto'>;
}

export function calculateTourCardPosition(
  target: TourTargetRect,
  card: TourCardSize,
  requestedPlacement: TourPlacement,
): TourCardPosition {
  const placement = choosePlacement(
    requestedPlacement,
    target,
    card,
  );

  let top =
    target.top +
    target.height / 2 -
    card.height / 2;

  let left =
    target.left +
    target.width / 2 -
    card.width / 2;

  if (placement === 'top') {
    top = target.top - card.height - CARD_GAP;
  }
  if (placement === 'right') {
    left = target.right + CARD_GAP;
  }
  if (placement === 'bottom') {
    top = target.bottom + CARD_GAP;
  }
  if (placement === 'left') {
    left = target.left - card.width - CARD_GAP;
  }

  const maximumLeft = Math.max(
    VIEWPORT_MARGIN,
    window.innerWidth - card.width - VIEWPORT_MARGIN,
  );
  const maximumTop = Math.max(
    VIEWPORT_MARGIN,
    window.innerHeight - card.height - VIEWPORT_MARGIN,
  );

  const clampedLeft = clamp(left, VIEWPORT_MARGIN, maximumLeft);
  const clampedTop = clamp(top, VIEWPORT_MARGIN, maximumTop);
  
  const cardCenter = {
    x: clampedLeft + 38,
    y: clampedTop + 38,
  };

  // Calculate where the eye should look based on target position relative to card
  const targetCenterX = target.left + target.width / 2;
  const targetCenterY = target.top + target.height / 2;
  
  const dx = targetCenterX - cardCenter.x;
  const dy = targetCenterY - cardCenter.y;
  
  let eyeDirection: 'up' | 'down' | 'left' | 'right' | 'center' = 'center';
  
  if (Math.abs(dx) > Math.abs(dy)) {
    eyeDirection = dx > 0 ? 'right' : 'left';
  } else {
    eyeDirection = dy > 0 ? 'down' : 'up';
  }

  return {
    placement,
    left: clampedLeft,
    top: clampedTop,
    cardCenter,
    eyeDirection,
  };
}