import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEasing,
  deterministicShakeOffset,
  formatShortDuration,
  formatTimecode,
  interpolateKeyframes,
} from './easing';
import type { Keyframe } from '../types/template';

test('applyEasing clamps bounds and curves monotonically where expected', () => {
  assert.equal(applyEasing(-0.5, 'linear'), 0);
  assert.equal(applyEasing(1.5, 'linear'), 1);
  assert.equal(applyEasing(0.5, 'linear'), 0.5);
  assert.ok(applyEasing(0.5, 'easeOutCubic') > 0.5);
  assert.equal(applyEasing(0.5, 'easeInOutQuad'), 0.5);
  assert.ok(applyEasing(1, 'bounceOut') === 1);
});

test('interpolateKeyframes interpolates properties between keyframes', () => {
  const keyframes: Keyframe[] = [
    {
      time: 0,
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 0,
      blur: 10,
      shakeIntensity: 0,
      flashOpacity: 1,
      easing: 'linear',
    },
    {
      time: 2,
      x: 0.4,
      y: -0.2,
      scale: 1.5,
      rotation: 10,
      opacity: 1,
      blur: 0,
      shakeIntensity: 0.8,
      flashOpacity: 0,
      easing: 'linear',
    },
  ];

  const mid = interpolateKeyframes(keyframes, 1);
  assert.ok(Math.abs(mid.x - 0.2) < 1e-6);
  assert.ok(Math.abs(mid.y - -0.1) < 1e-6);
  assert.ok(Math.abs(mid.scale - 1.25) < 1e-6);
  assert.ok(Math.abs(mid.rotation - 5) < 1e-6);
  assert.ok(Math.abs(mid.opacity - 0.5) < 1e-6);
  assert.ok(Math.abs(mid.blur - 5) < 1e-6);
  assert.ok(Math.abs(mid.flashOpacity - 0.5) < 1e-6);

  const before = interpolateKeyframes(keyframes, -1);
  assert.equal(before.scale, 1);

  const after = interpolateKeyframes(keyframes, 5);
  assert.equal(after.scale, 1.5);
});

test('deterministicShakeOffset returns zero when intensity is zero and deterministic vector otherwise', () => {
  assert.deepEqual(deterministicShakeOffset(1.2, 0, 1080), { dx: 0, dy: 0, dRot: 0 });
  const a = deterministicShakeOffset(2.34, 0.5, 1080);
  const b = deterministicShakeOffset(2.34, 0.5, 1080);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.dx) > 0 || Math.abs(a.dy) > 0);
});

test('timecode formatters output expected MM:SS and M:SS strings', () => {
  assert.equal(formatTimecode(0), '00:00');
  assert.equal(formatTimecode(15.8), '00:15');
  assert.equal(formatTimecode(75), '01:15');
  assert.equal(formatShortDuration(15), '0:15');
  assert.equal(formatShortDuration(65), '1:05');
});
