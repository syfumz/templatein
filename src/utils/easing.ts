import type { EasingType, Keyframe } from '../types/template';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function applyEasing(t: number, easing: EasingType): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return x;
    case 'easeOutCubic':
      return 1 - Math.pow(1 - x, 3);
    case 'easeInOutQuad':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'bounceOut': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) {
        return n1 * x * x;
      } else if (x < 2 / d1) {
        const u = x - 1.5 / d1;
        return n1 * u * u + 0.75;
      } else if (x < 2.5 / d1) {
        const u = x - 2.25 / d1;
        return n1 * u * u + 0.9375;
      } else {
        const u = x - 2.625 / d1;
        return n1 * u * u + 0.984375;
      }
    }
    default:
      return x;
  }
}

export type EvaluatedKeyframe = Omit<Keyframe, 'time' | 'easing'>;

const DEFAULT_EVALUATED: EvaluatedKeyframe = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  blur: 0,
  shakeIntensity: 0,
  flashOpacity: 0,
};

export function interpolateKeyframes(keyframes: Keyframe[], localTime: number): EvaluatedKeyframe {
  if (keyframes.length === 0) {
    return { ...DEFAULT_EVALUATED };
  }
  if (keyframes.length === 1 || localTime <= keyframes[0].time) {
    const k = keyframes[0];
    return {
      x: k.x,
      y: k.y,
      scale: k.scale,
      rotation: k.rotation,
      opacity: k.opacity,
      blur: k.blur,
      shakeIntensity: k.shakeIntensity,
      flashOpacity: k.flashOpacity,
    };
  }

  const last = keyframes[keyframes.length - 1];
  if (localTime >= last.time) {
    return {
      x: last.x,
      y: last.y,
      scale: last.scale,
      rotation: last.rotation,
      opacity: last.opacity,
      blur: last.blur,
      shakeIntensity: last.shakeIntensity,
      flashOpacity: last.flashOpacity,
    };
  }

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = b.time - a.time;
      const rawT = span > 0 ? (localTime - a.time) / span : 1;
      const easedT = applyEasing(rawT, a.easing);
      return {
        x: lerp(a.x, b.x, easedT),
        y: lerp(a.y, b.y, easedT),
        scale: lerp(a.scale, b.scale, easedT),
        rotation: lerp(a.rotation, b.rotation, easedT),
        opacity: lerp(a.opacity, b.opacity, easedT),
        blur: lerp(a.blur, b.blur, easedT),
        shakeIntensity: lerp(a.shakeIntensity, b.shakeIntensity, easedT),
        flashOpacity: lerp(a.flashOpacity, b.flashOpacity, easedT),
      };
    }
  }

  return { ...DEFAULT_EVALUATED };
}

/**
 * Deterministic pseudo-random shake vector for time t so preview and offline export
 * produce identical frame-accurate camera shake without Math.random().
 */
export function deterministicShakeOffset(time: number, intensity: number, width: number): { dx: number; dy: number; dRot: number } {
  if (intensity <= 0.001) {
    return { dx: 0, dy: 0, dRot: 0 };
  }
  const amp = intensity * width * 0.032;
  const dx = Math.sin(time * 53.7) * Math.cos(time * 29.3) * amp;
  const dy = Math.cos(time * 47.1) * Math.sin(time * 31.9) * amp;
  const dRot = Math.sin(time * 41.3) * intensity * 2.4;
  return { dx, dy, dRot };
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
