export type TourPlacement =
  | 'auto'
  | 'top'
  | 'right'
  | 'bottom'
  | 'left';

export type TourStep = {
  target: string;
  title: string;
  content: string;
  placement?: TourPlacement;
  requiredPermission?: string;
  spotlightPadding?: number;
};

export type TourDefinition = {
  key: string;
  label: string;
  steps: TourStep[];
};

export type TourTargetRect = {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
};

export type TourCardSize = {
  width: number;
  height: number;
};

export type TourCardPosition = {
  top: number;
  left: number;
  placement: Exclude<TourPlacement, 'auto'>;
  cardCenter: { x: number; y: number };
  eyeDirection: 'up' | 'down' | 'left' | 'right' | 'center'; // Added this
};