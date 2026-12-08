import type { SwipeSpeed } from '@/types';

export const DEFAULT_SWIPE_SPEED: SwipeSpeed = 'normal';
export const SWIPE_SPEED_PREF_KEY = 'swipe_speed';
export const HIGH_SENSITIVITY_PREF_KEY = 'high_sensitivity';

export interface SwipePhysics {
  flyDuration: number;
  dropXDuration: number;
  dropYDuration: number;
  springDamping: number;
  springStiffness: number;
  activationOffset: number;
  upMultiplier: number;
  downMultiplier: number;
  horizontalMultiplier: number;
  upThreshold: number;
  downThreshold: number;
  horizontalThreshold: number;
  velocityThreshold: number;
  velocityMinDistance: number;
}

export interface DragTransformResult {
  tx: number;
  ty: number;
  pointerX: number;
  pointerY: number;
}

const SPEED_PROFILES: Record<
  SwipeSpeed,
  Pick<SwipePhysics, 'flyDuration' | 'dropXDuration' | 'dropYDuration' | 'springDamping' | 'springStiffness'>
> = {
  normal: {
    flyDuration: 220,
    dropXDuration: 140,
    dropYDuration: 180,
    springDamping: 18,
    springStiffness: 220,
  },
  fast: {
    flyDuration: 130,
    dropXDuration: 90,
    dropYDuration: 110,
    springDamping: 22,
    springStiffness: 320,
  },
  instant: {
    flyDuration: 60,
    dropXDuration: 50,
    dropYDuration: 60,
    springDamping: 28,
    springStiffness: 460,
  },
};

export function parseSwipeSpeed(raw: string): SwipeSpeed {
  if (raw === 'fast' || raw === 'instant' || raw === 'normal') return raw;
  return DEFAULT_SWIPE_SPEED;
}

export function resolveSwipePhysics(speed: SwipeSpeed, highSensitivity: boolean): SwipePhysics {
  const timing = SPEED_PROFILES[speed] ?? SPEED_PROFILES.normal;
  if (highSensitivity) {
    return {
      ...timing,
      activationOffset: 5,
      upMultiplier: 3.2,
      downMultiplier: 5.2,
      horizontalMultiplier: 5.0,
      upThreshold: -26,
      downThreshold: 22,
      horizontalThreshold: 20,
      velocityThreshold: 260,
      velocityMinDistance: 10,
    };
  }
  return {
    ...timing,
    activationOffset: 10,
    upMultiplier: 1,
    downMultiplier: 1,
    horizontalMultiplier: 1,
    upThreshold: -85,
    downThreshold: 85,
    horizontalThreshold: 90,
    velocityThreshold: 900,
    velocityMinDistance: 40,
  };
}

export function computeSimulatedDrag(
  absoluteX: number,
  absoluteY: number,
  translationX: number,
  translationY: number,
  physics: Pick<SwipePhysics, 'upMultiplier' | 'downMultiplier' | 'horizontalMultiplier'>,
  bounds?: { width: number; height: number; margin?: number },
): DragTransformResult {
  'worklet';
  const tx = translationX * physics.horizontalMultiplier;
  const ty = translationY < 0
    ? translationY * physics.upMultiplier
    : translationY * physics.downMultiplier;
  const originX = absoluteX - translationX;
  const originY = absoluteY - translationY;
  let pointerX = originX + tx;
  let pointerY = originY + ty;
  if (bounds && bounds.width > 0 && bounds.height > 0) {
    const margin = bounds.margin ?? 12;
    const minX = Math.min(margin, bounds.width / 2);
    const maxX = Math.max(minX, bounds.width - margin);
    const minY = Math.min(margin, bounds.height / 2);
    const maxY = Math.max(minY, bounds.height - margin);
    pointerX = Math.min(maxX, Math.max(minX, pointerX));
    pointerY = Math.min(maxY, Math.max(minY, pointerY));
  }
  return {
    tx,
    ty,
    pointerX,
    pointerY,
  };
}
